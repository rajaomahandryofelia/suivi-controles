from django.db.models import Avg, Count, Exists, OuterRef, Q
from django.db.models.functions import ExtractMonth, ExtractYear
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from comptes.permissions import est_directeur
from referentiels.models import Site

from .models import Mission, NonConformite, Rapport

MOIS = ["Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Août", "Sep", "Oct", "Nov", "Déc"]

LIBELLES_REGION = dict(Site.Region.choices)
LIBELLES_GRAVITE = dict(NonConformite.Gravite.choices)


class EstDirecteur(BasePermission):
    """Les statistiques avancées sont réservées au Directeur."""

    def has_permission(self, request, view):
        return est_directeur(request.user)


def _controles():
    """Un contrôle = une mission clôturée."""
    return Mission.objects.filter(statut=Mission.Statut.CLOTUREE)


def _libelle_region(cle):
    return LIBELLES_REGION.get(cle, "Non renseignée") if cle else "Non renseignée"


class KpiView(APIView):
    """Les 4 cartes du haut de la page."""

    permission_classes = [EstDirecteur]

    def get(self, request):
        sites = Site.objects.aggregate(
            total=Count("id"),
            suivis=Count("id", filter=Q(est_actif=True)),
        )
        anomalies = NonConformite.objects.aggregate(
            total=Count("id"),
            ouvertes=Count("id", filter=Q(statut=NonConformite.Statut.OUVERTE)),
        )
        score = Rapport.objects.exclude(statut=Rapport.Statut.REJETE).aggregate(
            moyenne=Avg("score_conformite")
        )["moyenne"]

        return Response(
            {
                "total_sites": sites["total"],
                "sites_suivis": sites["suivis"],
                "total_controles": _controles().count(),
                "total_anomalies": anomalies["total"],
                "anomalies_ouvertes": anomalies["ouvertes"],
                # None tant qu'aucun rapport n'existe
                "taux_conformite": round(float(score), 1) if score is not None else None,
            }
        )


class ControlesParRegionView(APIView):
    """Barres : contrôles par région, du plus contrôlé au moins contrôlé."""

    permission_classes = [EstDirecteur]

    def get(self, request):
        # Une seule requête : sites et contrôles de chaque région
        lignes = (
            Site.objects.values("region")
            .annotate(
                nombre_sites=Count("id", distinct=True),
                total=Count(
                    "missions",
                    filter=Q(missions__statut=Mission.Statut.CLOTUREE),
                    distinct=True,
                ),
            )
            .order_by("-total", "region")
        )
        return Response(
            [
                {
                    "region": ligne["region"],
                    "libelle": _libelle_region(ligne["region"]),
                    "total": ligne["total"],
                    "nombre_sites": ligne["nombre_sites"],
                }
                for ligne in lignes
            ]
        )


class ControlesParMoisView(APIView):
    """Courbe : contrôles de chaque mois d'une année (?annee=2026, année en cours par défaut)."""

    permission_classes = [EstDirecteur]

    def get(self, request):
        annee_courante = timezone.localdate().year
        try:
            annee = int(request.query_params.get("annee", annee_courante))
        except ValueError:
            raise ValidationError("L'année est invalide.")

        controles = _controles().filter(date_fin_reelle__isnull=False)

        par_mois = {
            ligne["mois"]: ligne["total"]
            for ligne in controles.filter(date_fin_reelle__year=annee)
            .annotate(mois=ExtractMonth("date_fin_reelle"))
            .values("mois")
            .annotate(total=Count("id"))
            .order_by("mois")
        }

        annees = set(
            controles.annotate(a=ExtractYear("date_fin_reelle"))
            .values_list("a", flat=True)
            .order_by("a")
            .distinct()
        )
        annees.add(annee_courante)

        # Les 12 mois sont toujours présents : un mois sans contrôle vaut 0
        mois = [
            {"mois": numero, "libelle": MOIS[numero - 1], "total": par_mois.get(numero, 0)}
            for numero in range(1, 13)
        ]
        return Response(
            {
                "annee": annee,
                "annees_disponibles": sorted(annees, reverse=True),
                "total": sum(m["total"] for m in mois),
                "mois": mois,
            }
        )


def _a_gravite(gravite):
    """Vrai si la mission a au moins une non-conformité de cette gravité."""
    return Exists(
        NonConformite.objects.filter(reponse__mission=OuterRef("pk"), gravite=gravite)
    )


def _criticite_site(critiques, majeures):
    if critiques > 0:
        return NonConformite.Gravite.CRITIQUE
    if majeures > 0:
        return NonConformite.Gravite.MAJEURE
    return NonConformite.Gravite.MINEURE


class AnomaliesView(APIView):
    """Camembert (répartition des contrôles) et top 10 des sites problématiques."""

    permission_classes = [EstDirecteur]

    def get(self, request):
        G = NonConformite.Gravite

        # Camembert : une mission compte une seule fois, selon sa pire gravité
        repartition = (
            _controles()
            .annotate(
                a_critique=_a_gravite(G.CRITIQUE),
                a_majeure=_a_gravite(G.MAJEURE),
                a_mineure=_a_gravite(G.MINEURE),
            )
            .aggregate(
                critiques=Count("pk", filter=Q(a_critique=True)),
                majeures=Count("pk", filter=Q(a_critique=False, a_majeure=True)),
                mineures=Count(
                    "pk", filter=Q(a_critique=False, a_majeure=False, a_mineure=True)
                ),
                sans=Count(
                    "pk", filter=Q(a_critique=False, a_majeure=False, a_mineure=False)
                ),
            )
        )

        # Top 10 : les sites qui cumulent le plus de non-conformités
        sites = (
            Site.objects.annotate(
                total_anomalies=Count("non_conformites"),
                critiques=Count("non_conformites", filter=Q(non_conformites__gravite=G.CRITIQUE)),
                majeures=Count("non_conformites", filter=Q(non_conformites__gravite=G.MAJEURE)),
                mineures=Count("non_conformites", filter=Q(non_conformites__gravite=G.MINEURE)),
            )
            .filter(total_anomalies__gt=0)
            .order_by("-total_anomalies", "-critiques", "nom")[:10]
        )

        top_sites = []
        for site in sites:
            criticite = _criticite_site(site.critiques, site.majeures)
            top_sites.append(
                {
                    "id": site.id,
                    "nom": site.nom,
                    "region": _libelle_region(site.region),
                    "total_anomalies": site.total_anomalies,
                    "critiques": site.critiques,
                    "majeures": site.majeures,
                    "mineures": site.mineures,
                    "criticite": criticite,
                    "criticite_libelle": LIBELLES_GRAVITE[criticite],
                }
            )

        return Response(
            {
                "total_controles": sum(repartition.values()),
                "repartition": [
                    {"cle": "SANS_ANOMALIE", "libelle": "Sans anomalie", "total": repartition["sans"]},
                    {"cle": "MINEURE", "libelle": "Anomalie mineure", "total": repartition["mineures"]},
                    {"cle": "MAJEURE", "libelle": "Anomalie majeure", "total": repartition["majeures"]},
                    {"cle": "CRITIQUE", "libelle": "Critique", "total": repartition["critiques"]},
                ],
                "top_sites": top_sites,
            }
        )