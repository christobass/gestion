#!/bin/bash
# Double-cliquez sur ce fichier (Mac) pour lancer l'application dans votre navigateur.
# Laissez cette fenêtre ouverte pendant l'utilisation ; fermez-la pour arrêter.
cd "$(dirname "$0")" || exit 1
PORT=8765
URL="http://localhost:$PORT"

# Serveur déjà lancé ? On ouvre simplement le navigateur.
if curl -s -o /dev/null "$URL"; then
  open "$URL"
  echo "L'application tourne déjà : $URL"
  exit 0
fi

echo "Lancement de Gestion Commandes sur $URL …"
(sleep 1 && open "$URL") &
python3 -m http.server "$PORT"
