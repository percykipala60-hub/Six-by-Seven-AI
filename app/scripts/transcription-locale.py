"""Serveur vocal local. Lancer avec le Python contenant faster-whisper."""
import io
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

# Carte graphique NVIDIA (12/12) : bibliothèques cuBLAS et cuDNN installées dans ce Python (paquets nvidia-*). Leurs
# DLL doivent être trouvables avant de charger le moteur ; sans elles (ou sans carte), on reste sur le processeur.
def preparer_carte():
    """Vrai seulement si cuBLAS et cuDNN sont là : sans eux, le moteur sur la carte se fige au lieu d'échouer
    (12/12 : la dictée ne répondait plus), donc on ne tente même pas la carte."""
    import site
    trouves = set()
    for base in site.getsitepackages():
        for sous in ('cublas', 'cudnn', 'cuda_nvrtc'):
            dossier = os.path.join(base, 'nvidia', sous, 'bin')
            if os.path.isdir(dossier) and any(f.endswith('.dll') for f in os.listdir(dossier)):
                os.add_dll_directory(dossier)
                os.environ['PATH'] = dossier + os.pathsep + os.environ.get('PATH', '')
                trouves.add(sous)
    return {'cublas', 'cudnn'} <= trouves


CARTE_PRETE = preparer_carte()
from faster_whisper import WhisperModel  # noqa: E402

def appareils():
    """Carte graphique d'abord (float16, ~10 fois plus rapide), le processeur en secours."""
    if CARTE_PRETE and os.environ.get('SIX_VOIX_PROCESSEUR') != '1':
        try:
            import ctranslate2
            if ctranslate2.get_cuda_device_count() > 0:
                yield 'cuda', 'float16'
        except Exception:
            pass
    yield 'cpu', 'int8'


def ouvrir(nom):
    """Le modèle sur le meilleur appareil qui marche vraiment (une transcription d'essai le vérifie)."""
    import numpy
    derniere = None
    for appareil, calcul in appareils():
        try:
            m = WhisperModel(nom, device=appareil, compute_type=calcul)
            list(m.transcribe(numpy.zeros(16000, dtype=numpy.float32), language='fr')[0])
            print(f'Modèle {nom} sur {appareil}', flush=True)
            return m
        except Exception as e:
            derniere = e
    raise derniere

# Modèle Whisper (licence MIT). 03/12 : « base » (le plus petit) écrivait souvent du français en une autre
# langue ; « large-v3-turbo », déjà téléchargé, comprend bien mieux (accents compris). « base » en secours.
def charger():
    for nom in [os.environ.get('SIX_WHISPER_MODELE'), 'large-v3-turbo', 'base']:
        if not nom:
            continue
        try:
            return ouvrir(nom)
        except Exception:
            continue
    raise RuntimeError('Aucun modèle Whisper disponible.')


model = charger()
# Aperçu pendant la dictée : le petit modèle « base » (déjà là, en secours) transcrit ~8 fois plus vite sur le
# processeur ; le texte final reste celui du grand modèle, et la correction de fin de dictée le remet au propre.
try:
    modele_apercu = ouvrir(os.environ.get('SIX_WHISPER_APERCU', 'base'))
except Exception:
    modele_apercu = model
LANGUES = {'fr', 'en', 'es', 'de', 'zh', 'ln', 'sw'}
# Langue retenue quand la détection hésite : celle de la personne (le français de Six).
LANGUE_PAR_DEFAUT = os.environ.get('SIX_LANGUE_VOIX', 'fr')
# Amorce dans la langue parlée : Whisper continue dans la langue de l'amorce et écrit « Six » (pas « 6 »).
AMORCES = {
    'fr': 'Bonjour Six, voici ma demande.',
    'en': 'Hello Six, here is my request.',
    'es': 'Hola Six, esta es mi petición.',
    'de': 'Hallo Six, hier ist meine Bitte.',
}


def choisir_langue(probas):
    """Langue parmi celles de Six seulement. La langue par défaut gagne dès qu'elle est plausible : un français
    avec accent était souvent pris pour de l'anglais (12/12, « fixé sur l'anglais »). Une autre langue n'est
    choisie que si elle est presque certaine (85 %) et que le français est peu probable (moins de 10 %)."""
    permises = [(l, p) for l, p in (probas or []) if l in LANGUES]
    if not permises:
        return LANGUE_PAR_DEFAUT
    defaut = next((p for l, p in permises if l == LANGUE_PAR_DEFAUT), 0.0)
    langue, proba = max(permises, key=lambda x: x[1])
    if langue == LANGUE_PAR_DEFAUT or (proba >= 0.85 and defaut < 0.1):
        return langue
    return LANGUE_PAR_DEFAUT


class Transcription(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def repondre(self, status, data):
        payload = json.dumps(data).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        self.repondre(200 if self.path == '/health' else 404, {'ready': True})

    def do_POST(self):
        adresse = urlparse(self.path)
        if adresse.path != '/transcribe' or self.headers.get('Origin'):
            self.repondre(403, {'error': 'Requête refusée.'})
            return
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= 10 * 1024 * 1024:
                self.repondre(413, {'error': 'Audio trop volumineux ou vide.'})
                return
            self.connection.settimeout(30)
            audio = self.rfile.read(size)
            demandee = parse_qs(adresse.query).get('langue', ['fr'])[0]
            # Aperçu pendant la dictée : recherche simple (beam 1), plusieurs fois plus rapide sur le processeur. Le
            # texte final garde une recherche plus large, puis la correction de fin de dictée le remet au propre.
            rapide = parse_qs(adresse.query).get('rapide', ['0'])[0] == '1'
            langue = demandee if demandee in LANGUES else None
            # Aperçu (petit modèle, quelques secondes d'audio) : sa détection se trompe trop ; langue par défaut.
            if langue is None and rapide:
                langue = LANGUE_PAR_DEFAUT
            melange = False
            if langue is None:
                # « auto » : la détection (faite tout de suite, le texte n'est pas encore décodé) ne choisit
                # qu'entre les langues de Six. Une langue nettement dominante (80 %) est gardée pour tout le
                # message ; sinon la personne alterne (français et anglais…) : la langue est détectée morceau par
                # morceau (12/12, « je parle en anglais, je parle en français, des fois j'alterne »).
                _, info = model.transcribe(io.BytesIO(audio), vad_filter=True)
                langue = choisir_langue(info.all_language_probs)
                permises = [p for l, p in (info.all_language_probs or []) if l in LANGUES]
                melange = not permises or max(permises) < 0.8
            segments, _ = (modele_apercu if rapide else model).transcribe(
                io.BytesIO(audio),
                language=None if melange else langue,
                multilingual=melange,
                vad_filter=True,
                beam_size=1 if rapide else 3,
                # Sans reprise du texte précédent quand les langues alternent : l'une ne déteint pas sur l'autre.
                condition_on_previous_text=not rapide and not melange,
                initial_prompt='Six. Bonjour, hello.' if melange else AMORCES.get(langue, 'Six'),
            )
            texte = ' '.join(s.text.strip() for s in segments if not invente(s)).strip()
            self.repondre(200, {'texte': texte, 'langue': langue})
        except Exception:
            self.repondre(422, {'error': 'Audio illisible.'})


# Phrases que le moteur « entend » sur un silence ou un bruit (12/12 : « Il avait acheté des jantes » apparu en pleine
# dictée). Un morceau est écarté s'il est probablement du silence, si le moteur n'y croit presque pas, s'il se répète
# en boucle, ou s'il fait partie des phrases fantômes connues.
FANTOMES = (
    'sous-titres réalisés par', 'sous-titrage', 'amara.org', "merci d'avoir regardé", 'merci de votre attention',
    'abonnez-vous', 'thanks for watching', 'thank you for watching', 'subtitles by', 'il avait acheté des jantes',
)


def invente(segment):
    texte = segment.text.strip().lower()
    if not texte:
        return True
    if any(f in texte for f in FANTOMES):
        return True
    if getattr(segment, 'no_speech_prob', 0) > 0.6 and getattr(segment, 'avg_logprob', 0) < -0.8:
        return True
    if getattr(segment, 'avg_logprob', 0) < -1.2:
        return True
    return getattr(segment, 'compression_ratio', 0) > 2.6


print('Transcription locale prête sur 127.0.0.1:8765', flush=True)
HTTPServer(('127.0.0.1', 8765), Transcription).serve_forever()
