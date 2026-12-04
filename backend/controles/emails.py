"""E-mails envoyés à propos des missions et de leurs rapports (app controles)."""

import logging
import threading
from io import BytesIO

import qrcode
from django.conf import settings
from django.core.mail import EmailMessage
from django.db import connection, transaction
from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import Mission, Rapport

logger = logging.getLogger(__name__)


def lien_mission(mission):
    """Adresse de la mission dans l'application React (contenue dans le QR code)."""
    return f"{settings.URL_APPLICATION.rstrip('/')}/missions/{mission.pk}"


def lien_rapport(rapport):
    """Adresse du rapport dans l'application React (page Rapports, rapport ouvert)."""
    return f"{settings.URL_APPLICATION.rstrip('/')}/rapports?id={rapport.pk}"


def generer_qr_png(texte):
    """Retourne l'image PNG (en octets) du QR code contenant le texte donné."""
    tampon = BytesIO()
    qrcode.make(texte).save(tampon, format="PNG")
    return tampon.getvalue()


def envoyer_email_mission(mission):
    """Prévient le contrôleur d'une nouvelle mission, avec le QR code en pièce jointe.

    Retourne True si l'e-mail est parti. Une erreur ne bloque jamais la mission.
    """
    controleur = mission.controleur
    if not controleur.email:
        return False

    try:
        lien = lien_mission(mission)
        nom = controleur.get_full_name() or controleur.username

        debut = f"{mission.date_prevue:%d/%m/%Y}"
        if mission.heure_prevue:
            debut += f" à {mission.heure_prevue:%H:%M}"

        lignes = [
            f"Site à contrôler : {mission.site.nom}",
            f"Localisation : {mission.site.localisation}",
            f"Début prévu : {debut}",
        ]
        if mission.date_fin_prevue:
            fin = f"{mission.date_fin_prevue:%d/%m/%Y}"
            if mission.heure_fin_prevue:
                fin += f" à {mission.heure_fin_prevue:%H:%M}"
            lignes.append(f"Fin prévue : {fin}")

        details = "\n".join(lignes)
        corps = (
            f"Bonjour {nom},\n\n"
            "Une nouvelle mission de contrôle vous a été attribuée.\n\n"
            f"{details}\n\n"
            "Pour ouvrir directement la mission, scannez le QR code joint à cet e-mail "
            "ou cliquez sur ce lien :\n"
            f"{lien}\n\n"
            "Cordialement,\n"
            "La Direction"
        )

        message = EmailMessage(
            subject=f"Nouvelle mission : {mission.site.nom} - {mission.date_prevue:%d/%m/%Y}",
            body=corps,
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[controleur.email],
        )
        message.attach(f"qr-mission-{mission.pk}.png", generer_qr_png(lien), "image/png")
        message.send(fail_silently=False)
        return True
    except Exception:
        logger.exception("Échec d'envoi de l'e-mail de mission à %s", controleur.email)
        return False


def _envoyer_en_arriere_plan(mission_id):
    """Relit la mission en base puis envoie l'e-mail (exécuté dans un fil séparé)."""
    try:
        mission = Mission.objects.select_related("controleur", "site").get(pk=mission_id)
        envoyer_email_mission(mission)
    except Exception:
        logger.exception("E-mail de la mission %s non envoyé", mission_id)
    finally:
        connection.close()


@receiver(post_save, sender=Mission, dispatch_uid="email_nouvelle_mission")
def prevenir_nouvelle_mission(sender, instance, created, raw=False, **kwargs):
    """Dès qu'une mission est créée, l'e-mail part automatiquement."""
    if not created or raw:
        return
    mission_id = instance.pk
    # on_commit : on attend que la mission soit réellement enregistrée
    transaction.on_commit(
        lambda: threading.Thread(
            target=_envoyer_en_arriere_plan, args=(mission_id,)
        ).start()
    )


def _joindre_pdf(message, rapport):
    """Ajoute le PDF du rapport à l'e-mail. Retourne True si la pièce jointe est ajoutée.

    Un PDF introuvable ne doit pas empêcher l'e-mail de partir : on le signale
    dans les journaux et le message part simplement sans pièce jointe."""
    if not rapport.fichier_pdf:
        return False
    try:
        with rapport.fichier_pdf.open("rb") as fichier:
            contenu = fichier.read()
    except Exception:
        logger.exception("PDF du rapport %s illisible : e-mail envoyé sans pièce jointe", rapport.pk)
        return False
    message.attach(f"rapport-mission-{rapport.mission_id}.pdf", contenu, "application/pdf")
    return True


def envoyer_email_rapport(rapport):
    """Prévient le contrôleur que son rapport est validé ou rejeté, PDF en pièce jointe.

    Retourne True si l'e-mail est parti.
    """
    controleur = rapport.mission.controleur
    if not controleur.email:
        return False

    try:
        mission = rapport.mission
        nom = controleur.get_full_name() or controleur.username
        rejete = rapport.statut == Rapport.Statut.REJETE
        decision = "rejeté" if rejete else "validé"

        corps = (
            f"Bonjour {nom},\n\n"
            f"Le Directeur a {decision} votre rapport de contrôle.\n\n"
            f"Site : {mission.site.nom}\n"
            f"Date de la mission : {mission.date_prevue:%d/%m/%Y}\n"
            f"Score de conformité : {rapport.score_conformite} %\n\n"
        )
        if rejete:
            corps += (
                f"Motif du rejet : {rapport.motif_rejet}\n\n"
                "La mission est rouverte : corrigez la grille de contrôle, "
                "puis clôturez de nouveau la mission.\n"
                f"{lien_mission(mission)}\n\n"
            )
        corps += "Le rapport en PDF est joint à cet e-mail.\n\n"
        corps += "Cordialement,\nLa Direction"

        message = EmailMessage(
            subject=f"Rapport {decision} : {mission.site.nom}",
            body=corps,
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[controleur.email],
        )
        _joindre_pdf(message, rapport)
        message.send(fail_silently=False)
        return True
    except Exception:
        logger.exception("Échec d'envoi de l'e-mail de rapport à %s", controleur.email)
        return False


def _envoyer_rapport_en_arriere_plan(rapport_id):
    try:
        rapport = Rapport.objects.select_related(
            "mission__controleur", "mission__site"
        ).get(pk=rapport_id)
        envoyer_email_rapport(rapport)
    except Exception:
        logger.exception("E-mail du rapport %s non envoyé", rapport_id)
    finally:
        connection.close()


def programmer_email_rapport(rapport):
    """Envoie l'e-mail en arrière-plan : la page n'attend pas."""
    rapport_id = rapport.pk
    transaction.on_commit(
        lambda: threading.Thread(
            target=_envoyer_rapport_en_arriere_plan, args=(rapport_id,)
        ).start()
    )


# --------------------------------------------------------------------------
# Clôture d'une mission : le Directeur reçoit le rapport à valider
# --------------------------------------------------------------------------

def envoyer_email_cloture(rapport):
    """Prévient le Directeur qu'un rapport l'attend, avec le PDF en pièce jointe.

    Retourne True si l'e-mail est parti. Sans Directeur rattaché à la mission
    ou sans adresse e-mail, rien n'est envoyé (et rien ne casse).
    """
    mission = rapport.mission
    directeur = mission.directeur
    if directeur is None or not directeur.email:
        return False

    try:
        controleur = mission.controleur
        nom_directeur = directeur.get_full_name() or directeur.username
        nom_controleur = controleur.get_full_name() or controleur.username

        corps = (
            f"Bonjour {nom_directeur},\n\n"
            f"{nom_controleur} vient de clôturer une mission de contrôle. "
            "Le rapport est en attente de votre décision.\n\n"
            f"Site : {mission.site.nom}\n"
            f"Date de la mission : {mission.date_prevue:%d/%m/%Y}\n"
            f"Score de conformité : {rapport.score_conformite} %\n\n"
            "Le rapport en PDF est joint à cet e-mail. Pour le valider ou le rejeter :\n"
            f"{lien_rapport(rapport)}\n\n"
            "Cordialement,\n"
            "Suivi des contrôles"
        )

        message = EmailMessage(
            subject=f"Rapport à traiter : {mission.site.nom} - {mission.date_prevue:%d/%m/%Y}",
            body=corps,
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[directeur.email],
        )
        _joindre_pdf(message, rapport)
        message.send(fail_silently=False)
        return True
    except Exception:
        logger.exception("Échec d'envoi de l'e-mail de clôture au directeur %s", directeur.email)
        return False


def _envoyer_cloture_en_arriere_plan(rapport_id):
    try:
        rapport = Rapport.objects.select_related(
            "mission__controleur", "mission__site"
        ).get(pk=rapport_id)
        envoyer_email_cloture(rapport)
    except Exception:
        logger.exception("E-mail de clôture du rapport %s non envoyé", rapport_id)
    finally:
        connection.close()


def programmer_email_cloture(rapport):
    """Envoie l'e-mail au Directeur en arrière-plan : la clôture n'attend pas."""
    rapport_id = rapport.pk
    transaction.on_commit(
        lambda: threading.Thread(
            target=_envoyer_cloture_en_arriere_plan, args=(rapport_id,)
        ).start()
    )