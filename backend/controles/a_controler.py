"""« À contrôler » : les sites jamais contrôlés et les contrôleurs libres à une date."""

from django.db.models import Count, Exists, OuterRef, Q
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from comptes.models import Utilisateur
from comptes.permissions import est_directeur
from conventions.models import Convention
from conventions.services import convention_active_pour
from referentiels.models import ModeleGrille, Site

from .models import Mission, Tournee


def _verifier_directeur(utilisateur):
    if not est_directeur(utilisateur):
        raise PermissionDenied("Cette page est réservée au Directeur.")


def _lire_date(request, obligatoire):
    """Lit ?date=AAAA-MM-JJ. Sans date : aujourd'hui, sauf si elle est obligatoire."""
    texte = request.query_params.get("date")
    if not texte:
        if obligatoire:
            raise ValidationError({"date": "Indiquez la date de la mission."})
        return timezone.localdate()

    try:
        jour = parse_date(texte)
    except ValueError:
        jour = None
    if jour is None:
        raise ValidationError({"date": "Date invalide (format AAAA-MM-JJ)."})
    if jour < timezone.localdate():
        raise ValidationError({"date": "La date ne peut pas être passée."})
    return jour


def _diagnostic_grille(modeles):
    """Où en est la grille d'un type de site : prête, ou ce qui manque.

    `modeles` : les modèles de grille de ce type (avec nb_criteres). Pour une mission,
    il faut un modèle actif qui contient au moins un critère."""
    for modele in modeles:
        if modele.est_actif and modele.nb_criteres > 0:
            return {"etat": "prete", "modele_id": modele.pk}
    for modele in modeles:
        if modele.est_actif:
            return {"etat": "modele_sans_critere", "modele_id": modele.pk}
    if modeles:
        # Tous désactivés : on propose celui qui a le plus de critères
        meilleur = max(modeles, key=lambda m: m.nb_criteres)
        return {"etat": "modele_inactif", "modele_id": meilleur.pk}
    return {"etat": "aucun_modele", "modele_id": None}


def _motif_convention_absente(derniere):
    """Pourquoi le site n'a pas de convention active : texte de la pastille."""
    if derniere is None:
        return "Aucune convention"
    if derniere.statut == Convention.Statut.ACTIVE:
        # Active, mais sa période ne couvre pas la date retenue
        return "Convention hors période"
    return f"Convention {derniere.get_statut_display().lower()}"


class SitesAControlerView(APIView):
    """GET /api/controles/a-controler/sites/  (Directeur)

    Les sites actifs qui n'ont aucune mission : jamais contrôlés, et pas de
    contrôle déjà prévu. Pour chacun, on dit s'il est prêt à être contrôlé :
    grille (bloquant) et convention (une dérogation reste possible).

    Paramètre facultatif ?date=AAAA-MM-JJ : date retenue pour juger la convention
    (par défaut, aujourd'hui). Les sites prêts passent en premier.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        _verifier_directeur(request.user)
        jour = _lire_date(request, obligatoire=False)

        # Modèles de grille, rangés par type de site
        modeles_par_type = {}
        for modele in ModeleGrille.objects.annotate(nb_criteres=Count("criteres")).order_by("id"):
            modeles_par_type.setdefault(modele.type_site_id, []).append(modele)

        sites = (
            Site.objects.filter(est_actif=True, missions__isnull=True)
            .select_related("partenaire", "type_site")
            .order_by("nom")
        )

        elements = []
        for site in sites:
            grille = _diagnostic_grille(modeles_par_type.get(site.type_site_id, []))

            # Convention : celle qui est active, sinon la plus récente de ce site (à ouvrir
            # pour la corriger ou la renouveler), sinon aucune
            convention_id = None
            convention_motif = None
            if not site.partenaire_id:
                convention = "sans_partenaire"
            else:
                active = convention_active_pour(site, jour)
                if active:
                    convention = "active"
                    convention_id = active.pk
                else:
                    convention = "absente"
                    derniere = (
                        Convention.objects.filter(site=site)
                        .order_by("-date_debut", "-id")
                        .first()
                    )
                    convention_id = derniere.pk if derniere else None
                    convention_motif = _motif_convention_absente(derniere)

            elements.append(
                {
                    "id": site.pk,
                    "nom": site.nom,
                    "localisation": site.localisation,
                    "region": site.region,
                    "region_libelle": site.get_region_display(),
                    "service": site.service,
                    "service_libelle": site.get_service_display(),
                    "type_site_libelle": site.type_site.libelle,
                    "partenaire_id": site.partenaire_id,
                    "partenaire_nom": site.partenaire.nom if site.partenaire_id else None,
                    # Une convention active est exigée, sinon dérogation motivée du Directeur
                    "convention": convention,
                    "convention_id": convention_id,
                    "convention_motif": convention_motif,
                    "derogation_necessaire": convention == "absente",
                    # Sans modèle de grille prêt, l'attribution serait refusée
                    "grille": grille,
                    "grille_disponible": grille["etat"] == "prete",
                }
            )

        # Les sites prêts d'abord, puis par nom
        elements.sort(key=lambda e: (not e["grille_disponible"], e["nom"].lower()))

        return Response({"date": jour, "nombre": len(elements), "sites": elements})


class ControleursLibresView(APIView):
    """GET /api/controles/a-controler/controleurs/?date=AAAA-MM-JJ  (Directeur)

    Les contrôleurs qui peuvent recevoir une mission à cette date : compte actif,
    carte professionnelle valide ce jour-là, aucune tournée ce jour-là, et aucune
    mission en cours ou planifiée qui occupe cette date.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        _verifier_directeur(request.user)
        jour = _lire_date(request, obligatoire=True)

        tournee_ce_jour = Tournee.objects.filter(controleur=OuterRef("pk"), date=jour)

        # Mission en cours (quelle que soit sa date), ou planifiée sur ce jour
        mission_occupee = Mission.objects.filter(controleur=OuterRef("pk")).filter(
            Q(statut=Mission.Statut.EN_COURS)
            | (
                Q(statut=Mission.Statut.PLANIFIEE, date_prevue__lte=jour)
                & (
                    Q(date_fin_prevue__gte=jour)
                    | Q(date_fin_prevue__isnull=True, date_prevue=jour)
                )
            )
        )

        controleurs = (
            Utilisateur.objects.filter(
                role=Utilisateur.Role.CONTROLEUR,
                is_active=True,
                carte_professionnelle__date_delivrance__lte=jour,
                carte_professionnelle__date_expiration__gte=jour,
            )
            .select_related("carte_professionnelle")
            .annotate(
                a_une_tournee=Exists(tournee_ce_jour),
                est_occupe=Exists(mission_occupee),
                nombre_missions=Count(
                    "missions", filter=Q(missions__statut=Mission.Statut.CLOTUREE)
                ),
            )
            .filter(a_une_tournee=False, est_occupe=False)
            .order_by("last_name", "first_name")
        )

        elements = [
            {
                "id": c.pk,
                "nom": c.get_full_name() or c.username,
                "matricule": c.matricule,
                "telephone": c.telephone,
                "nombre_missions": c.nombre_missions,
                "carte_expire_le": c.carte_professionnelle.date_expiration,
                "photo": request.build_absolute_uri(c.photo.url) if c.photo else None,
            }
            for c in controleurs
        ]

        return Response({"date": jour, "nombre": len(elements), "controleurs": elements})