from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import CarteProfessionnelle, Utilisateur


class UtilisateurSerializer(serializers.ModelSerializer):
    """Les informations d'un utilisateur renvoyées à l'interface."""

    # URL absolue de la photo (grâce au « request » du contexte), ou null s'il n'y en a pas
    photo = serializers.ImageField(read_only=True)

    class Meta:
        model = Utilisateur
        fields = [
            "id",
            "username",
            "first_name",
            "last_name",
            "email",
            "role",
            "telephone",
            "matricule",
            "date_joined",
            "photo",
        ]
        read_only_fields = fields


class CarteProfessionnelleSerializer(serializers.ModelSerializer):
    """La carte professionnelle d'un contrôleur (lecture et saisie)."""

    class Meta:
        model = CarteProfessionnelle
        fields = ["numero", "date_delivrance", "date_expiration"]
        # Le contrôle d'unicité automatique de DRF répondrait en anglais : on le remplace
        # par validate_numero, qui répond en français et ignore la carte renouvelée.
        extra_kwargs = {"numero": {"validators": []}}

    def validate(self, donnees):
        # Valeurs saisies, sinon celles de la carte existante (utile si la saisie est partielle)
        delivrance = donnees.get("date_delivrance") or getattr(self.instance, "date_delivrance", None)
        expiration = donnees.get("date_expiration") or getattr(self.instance, "date_expiration", None)
        if delivrance and expiration and expiration <= delivrance:
            raise serializers.ValidationError(
                {"date_expiration": "L'expiration doit être après la délivrance."}
            )
        return donnees

    def validate_numero(self, valeur):
        valeur = valeur.strip()
        if not valeur:
            raise serializers.ValidationError("Le numéro est obligatoire.")
        # Le numéro est unique, sauf pour la carte qu'on est en train de renouveler
        doublon = CarteProfessionnelle.objects.filter(numero=valeur)
        if self.instance is not None:
            doublon = doublon.exclude(pk=self.instance.pk)
        if doublon.exists():
            raise serializers.ValidationError("Ce numéro de carte est déjà utilisé.")
        return valeur


class ControleurSerializer(UtilisateurSerializer):
    """Un contrôleur de la liste, avec le nombre de missions qu'il a déjà effectuées
    et sa carte professionnelle.

    `nombre_missions` est calculé par la vue (annotation) : voir ControleurListView.
    """

    nombre_missions = serializers.IntegerField(read_only=True, default=0)
    # allow_null : un contrôleur sans carte renvoie « carte_professionnelle: null »
    # (sans cela, la clé serait simplement absente de la réponse)
    carte_professionnelle = CarteProfessionnelleSerializer(read_only=True, allow_null=True)

    class Meta(UtilisateurSerializer.Meta):
        fields = UtilisateurSerializer.Meta.fields + [
            "nombre_missions",
            "carte_professionnelle",
        ]
        read_only_fields = fields


class PhotoSerializer(serializers.Serializer):
    """Vérifie que le fichier est réellement une image (Pillow) et pas trop lourd."""

    TYPES_OK = ("image/jpeg", "image/png", "image/webp")
    TAILLE_MAX = 5 * 1024 * 1024  # 5 Mo (le front envoie ~100 Ko après recadrage)

    photo = serializers.ImageField(
        error_messages={
            "required": "Aucun fichier reçu.",
            "invalid": "Aucun fichier reçu.",
            "invalid_image": "Ce fichier n'est pas une image valide.",
        }
    )

    def validate_photo(self, fichier):
        if fichier.content_type not in self.TYPES_OK:
            raise serializers.ValidationError("Format non supporté (JPG, PNG ou WebP).")
        if fichier.size > self.TAILLE_MAX:
            raise serializers.ValidationError("L'image dépasse 5 Mo.")
        return fichier


class ConnexionSerializer(serializers.Serializer):
    """Les données attendues pour se connecter."""

    username = serializers.CharField()
    password = serializers.CharField(write_only=True)


class InscriptionSerializer(serializers.ModelSerializer):
    """Les données saisies par un contrôleur qui demande un compte."""

    password = serializers.CharField(write_only=True)

    class Meta:
        model = Utilisateur
        fields = [
            "username",
            "password",
            "first_name",
            "last_name",
            "email",
            "telephone",
            "matricule",
        ]
        extra_kwargs = {
            "first_name": {"required": True, "allow_blank": False},
            "last_name": {"required": True, "allow_blank": False},
            "email": {"required": True, "allow_blank": False},
            "matricule": {"required": True, "allow_null": False, "allow_blank": False},
        }

    def validate(self, donnees):
        # On valide le mot de passe avec l'utilisateur en construction : Django peut alors
        # refuser un mot de passe trop proche du nom, de l'identifiant ou de l'e-mail.
        profil = {k: v for k, v in donnees.items() if k != "password"}
        try:
            validate_password(donnees["password"], user=Utilisateur(**profil))
        except DjangoValidationError as erreur:
            raise serializers.ValidationError({"password": list(erreur.messages)})
        return donnees

    def create(self, donnees):
        mot_de_passe = donnees.pop("password")
        # Toujours contrôleur, et inactif jusqu'à validation par le Directeur
        return Utilisateur.objects.create_user(
            **donnees,
            password=mot_de_passe,
            role=Utilisateur.Role.CONTROLEUR,
            is_active=False,
        )