# Steinfarbe

Kleine Web-App, die per Handykamera die Farbe von Rummy-Steinen nennt, auch bei schlechtem Licht und ohne Blitz.

## Funktionsweise

Der helle Stein dient als Weißreferenz. Ausgewertet wird nur das Verhältnis zwischen Ziffer und Stein je Farbkanal, gemittelt über etwa eine Sekunde. Farbstich und Helligkeit der Lampe kürzen sich so weitgehend heraus. Alle Bilder bleiben auf dem Gerät.

Fehlt einem Licht der Blauanteil fast ganz oder ist es zu dunkel, meldet die App das, statt zu raten.

## Benutzung

1. „Kamera starten“ und die Zahl formatfüllend in den Rahmen halten; rundherum soll nur Stein zu sehen sein.
2. Unter „Farben einstellen“ Farben abwählen, die im Spiel nicht vorkommen.
3. Bei Verwechslungen die Farbe an einem Stein bei gutem Licht anlernen.

## Entwicklung

Kein Build-Schritt, keine Abhängigkeiten.

    npm start   # http://localhost:8000
    npm test

## Veröffentlichen

Jeder Push auf den Standard-Branch testet die App und veröffentlicht sie über GitHub Pages (`.github/workflows/pages.yml`). Einmalig nötig: unter *Settings → Pages* als *Source* „GitHub Actions“ wählen.

Alternativ die Dateien auf einen beliebigen statischen Webspace legen. Die Kamera funktioniert nur über **https** (oder auf localhost).
