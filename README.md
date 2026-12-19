# Parcours AR

Web-App für den Parcoursaufbau beim Agility-Turnier: Parcoursplan aus SmarterAgility (Screenshot) laden, Geräte werden automatisch erkannt und per Augmented Reality am Hallenboden angezeigt.

**App öffnen:** https://zaleschak.github.io/parcours-ar/

## Ablauf
1. **Plan:** Screenshot des Plans laden. Raster, Hürden, Weitsprung, Slalom, Tunnel, A-Wand, Steg, Wippe, Nummern und die Anlaufseite (Seite, auf der die Nummer steht) werden erkannt. Statt Screenshot geht auch ein Kamerafoto des Plans („📷 Foto aufnehmen“): Ecken setzen, die App entzerrt das Bild. Orange markierte Geräte prüfen, bei Bedarf antippen und korrigieren.
2. **Aufbau:** Zwei Punkte in der Halle markieren und als Referenzpunkte A/B eintragen. „AR starten“, Punkt A und B mit dem Ring antippen, danach stehen die Geräte am Boden.

## Voraussetzungen
- AR: Android-Handy mit Chrome und „Google Play-Dienste für AR“ (ARCore).
- Geräteliste und 3D-Vorschau gehen in jedem Browser.

Alle Daten bleiben im Browser (localStorage), es gibt keinen Server.
