/* ==========================================================================
   OpenCCA - file manager (files.html). Talks to cgi-bin/files.cgi.
   Plain ES5, no build step. Strings live here, in the five panel languages.
   ========================================================================== */
(function () {
  'use strict';

  var API = '/cgi-bin/files.cgi';
  var EDIT_MAX = 262144;

  /* ---------- strings ---------------------------------------------------- */
  // fm_e_CODE = the errors of files.cgi, by their stable code.
  var STR = {
    en: {
      fm_go_adv: 'Open Advanced', fm_go: 'Go', fm_path_edit: 'Type a path',
      fm_up: 'Parent folder', fm_refresh: 'Reload',
      fm_upload: 'Upload', fm_mkdir: 'New folder', fm_newfile: 'New file', fm_filter: 'Filter',
      fm_sort_name: 'Name', fm_sort_size: 'Size', fm_sort_date: 'Date', fm_col_owner: 'Owner',
      fm_all: 'Select all', fm_menu: 'Actions for {0}', fm_close: 'Close',
      fm_copy: 'Copy', fm_cut: 'Cut', fm_perms: 'Permissions', fm_delete: 'Delete', fm_clear_sel: 'Clear',
      fm_paste: 'Paste here', fm_cancel: 'Cancel', fm_drop: 'Drop files to upload here',
      fm_download: 'Download', fm_download_tgz: 'Download .tar.gz', fm_edit: 'Edit', fm_rename: 'Rename',
      fm_open: 'Open', fm_save: 'Save', fm_create: 'Create', fm_apply: 'Apply', fm_replace: 'Overwrite',
      fm_selected: '{0} selected', fm_clip_copy: 'Copy {0} item(s)', fm_clip_cut: 'Move {0} item(s)',
      fm_empty: 'Empty folder', fm_nomatch: 'No match',
      fm_ro: 'read-only', fm_rw: 'read-write', fm_free: '{0} free of {1}',
      fm_folder_name: 'Folder name', fm_file_name: 'File name', fm_new_name: 'New name',
      fm_confirm_rm: 'Delete {0}? This cannot be undone.', fm_confirm_rm_n: 'Delete {0} items? This cannot be undone.',
      fm_overwrite: '"{0}" already exists. Overwrite it?',
      fm_csum_warn: '"{0}" is a stock Tigo file protected by the nightly checksum check. Overwrite it and update its checksum? A mistake here can break the CCA.',
      fm_csum_badge: 'Tigo', fm_csum_tip: 'Stock Tigo file: cannot be deleted or moved; overwriting updates its checksum.',
      fm_csum_dtip: 'Holds stock Tigo files: cannot be deleted or moved.',
      fm_ours_tip: 'Part of OpenCCA: without it the dashboard or the recovery page may stop working.',
      fm_ours_rm: 'Part of OpenCCA: {0}. Without it the dashboard or the recovery page may stop working.',
      fm_ours_mv: 'This is part of OpenCCA: under another name or in another folder, the dashboard or the recovery page may stop working. Continue?',
      fm_binary: '"{0}" is not a text file. Download it instead?',
      fm_modified: 'Modified', fm_mixed: 'Mixed line ends: saving makes them all {0}',
      fm_discard_q: 'Close "{0}" and lose the changes?', fm_discard: 'Discard changes',
      fm_kept: 'Your text is still here.',
      fm_owner: 'Owner (user or user:group)', fm_octal: 'Octal', fm_recursive: 'Apply to the contents too',
      fm_r: 'Read', fm_w: 'Write', fm_x: 'Exec', fm_user: 'Owner', fm_group: 'Group', fm_other: 'Others',
      fm_special: 'Special', fm_setuid: 'setuid', fm_setgid: 'setgid', fm_sticky: 'sticky',
      fm_done: 'Done', fm_uploaded: 'Uploaded {0}', fm_uploading: 'Uploading {0} ({1}/{2})',
      fm_up_busy: 'An upload is already running.',
      fm_saved: 'Saved', fm_saved_csum: 'Saved, checksum updated',
      fm_ffs_note: 'Files you add under /mnt/ffs are not in the system backup until it is refreshed.',
      fm_noauth: 'The file manager gives root access to the CCA files, so it works only when the panel is protected by a password. Set one in Advanced → Panel password.',
      fm_err: 'Error: {0}', fm_mode_cur: 'Current: {0}',
      fm_e_net: 'the CCA does not answer.', fm_e_badpath: 'invalid path.', fm_e_badname: 'invalid name.',
      fm_e_kernelfs: 'system folder, read-only here.', fm_e_readonly: 'this area is read-only.',
      fm_e_system: 'system folder or mount point: not allowed.',
      fm_e_csumfile: 'stock Tigo file: without it the nightly check would restore the firmware.',
      fm_e_csumdir: 'holds stock Tigo files: without them the nightly check would restore the firmware.',
      fm_e_csumwrite: 'stock Tigo file: overwriting needs a confirmation.',
      fm_e_csumfail: 'file written, but its checksum was not updated. Restore the original file before 01:05, or the CCA restores the Tigo firmware.',
      fm_e_notdir: 'folder not found.', fm_e_denied: 'cannot be opened.', fm_e_notfound: 'not found.',
      fm_e_notfile: 'not a regular file.', fm_e_toobig: 'too large for the editor (max 256 KiB): download it instead.',
      fm_e_badreq: 'invalid request.', fm_e_isdir: 'a folder with this name exists.', fm_e_exists: 'already exists here.',
      fm_e_nospace: 'not enough free space.', fm_e_writefail: 'the CCA could not complete the operation.',
      fm_e_partial: 'transfer incomplete, try again.', fm_e_leftover: 'copied, but the original could not be deleted.',
      fm_e_same: 'source and destination are the same.', fm_e_intoself: 'a folder cannot go inside itself.',
      fm_e_badmode: 'permissions must be octal, e.g. 755.', fm_e_badowner: 'owner must be user or user:group.',
      fm_e_cross: 'request refused: open this page from the CCA address.',
      fm_e_charset: 'the character "{0}" does not exist in this file\'s encoding ({1}).'
    },
    it: {
      fm_go_adv: 'Apri Avanzate', fm_go: 'Vai', fm_path_edit: 'Scrivi un percorso',
      fm_up: 'Cartella superiore', fm_refresh: 'Ricarica',
      fm_upload: 'Carica', fm_mkdir: 'Nuova cartella', fm_newfile: 'Nuovo file', fm_filter: 'Filtra',
      fm_sort_name: 'Nome', fm_sort_size: 'Dimensione', fm_sort_date: 'Data', fm_col_owner: 'Proprietario',
      fm_all: 'Seleziona tutto', fm_menu: 'Azioni per {0}', fm_close: 'Chiudi',
      fm_copy: 'Copia', fm_cut: 'Taglia', fm_perms: 'Permessi', fm_delete: 'Elimina', fm_clear_sel: 'Deseleziona',
      fm_paste: 'Incolla qui', fm_cancel: 'Annulla', fm_drop: 'Trascina qui i file da caricare',
      fm_download: 'Scarica', fm_download_tgz: 'Scarica .tar.gz', fm_edit: 'Modifica', fm_rename: 'Rinomina',
      fm_open: 'Apri', fm_save: 'Salva', fm_create: 'Crea', fm_apply: 'Applica', fm_replace: 'Sovrascrivi',
      fm_selected: '{0} selezionati', fm_clip_copy: 'Copia {0} elementi', fm_clip_cut: 'Sposta {0} elementi',
      fm_empty: 'Cartella vuota', fm_nomatch: 'Nessun risultato',
      fm_ro: 'sola lettura', fm_rw: 'lettura-scrittura', fm_free: '{0} liberi su {1}',
      fm_folder_name: 'Nome cartella', fm_file_name: 'Nome file', fm_new_name: 'Nuovo nome',
      fm_confirm_rm: 'Eliminare {0}? Non si può annullare.', fm_confirm_rm_n: 'Eliminare {0} elementi? Non si può annullare.',
      fm_overwrite: '"{0}" esiste già. Sovrascrivere?',
      fm_csum_warn: '"{0}" è un file originale Tigo protetto dal controllo checksum notturno. Sovrascriverlo e aggiornarne il checksum? Un errore qui può bloccare il CCA.',
      fm_csum_badge: 'Tigo', fm_csum_tip: 'File originale Tigo: non si può eliminare né spostare; sovrascriverlo aggiorna il checksum.',
      fm_csum_dtip: 'Contiene file originali Tigo: non si può eliminare né spostare.',
      fm_ours_tip: 'Fa parte di OpenCCA: senza, la dashboard o la pagina di recovery possono smettere di funzionare.',
      fm_ours_rm: 'Fa parte di OpenCCA: {0}. Senza, la dashboard o la pagina di recovery possono smettere di funzionare.',
      fm_ours_mv: 'Fa parte di OpenCCA: con un altro nome o in un\'altra cartella, la dashboard o la pagina di recovery possono smettere di funzionare. Continuare?',
      fm_binary: '"{0}" non è un file di testo. Vuoi scaricarlo?',
      fm_modified: 'Modificato', fm_mixed: 'Fine riga misti: salvando diventano tutti {0}',
      fm_discard_q: 'Chiudere "{0}" e perdere le modifiche?', fm_discard: 'Perdi le modifiche',
      fm_kept: 'Il tuo testo è ancora qui.',
      fm_owner: 'Proprietario (utente o utente:gruppo)', fm_octal: 'Ottale', fm_recursive: 'Applica anche al contenuto',
      fm_r: 'Lettura', fm_w: 'Scrittura', fm_x: 'Esec.', fm_user: 'Proprietario', fm_group: 'Gruppo', fm_other: 'Altri',
      fm_special: 'Speciali',
      fm_done: 'Fatto', fm_uploaded: 'Caricato {0}', fm_uploading: 'Caricamento {0} ({1}/{2})',
      fm_up_busy: 'C\'è già un caricamento in corso.',
      fm_saved: 'Salvato', fm_saved_csum: 'Salvato, checksum aggiornato',
      fm_ffs_note: 'I file aggiunti sotto /mnt/ffs entrano nel backup di sistema solo quando viene rigenerato.',
      fm_noauth: 'Il file manager dà accesso root ai file del CCA, quindi funziona solo se il pannello è protetto da password. Impostala in Avanzate → Password pannello.',
      fm_err: 'Errore: {0}', fm_mode_cur: 'Attuali: {0}',
      fm_e_net: 'il CCA non risponde.', fm_e_badpath: 'percorso non valido.', fm_e_badname: 'nome non valido.',
      fm_e_kernelfs: 'cartella di sistema, qui in sola lettura.', fm_e_readonly: 'quest\'area è in sola lettura.',
      fm_e_system: 'cartella di sistema o punto di montaggio: non consentito.',
      fm_e_csumfile: 'file originale Tigo: senza, il controllo notturno ripristinerebbe il firmware.',
      fm_e_csumdir: 'contiene file originali Tigo: senza, il controllo notturno ripristinerebbe il firmware.',
      fm_e_csumwrite: 'file originale Tigo: per sovrascriverlo serve una conferma.',
      fm_e_csumfail: 'file scritto, ma checksum non aggiornato. Rimetti il file originale prima delle 01:05, altrimenti il CCA ripristina il firmware Tigo.',
      fm_e_notdir: 'cartella non trovata.', fm_e_denied: 'non si può aprire.', fm_e_notfound: 'non trovato.',
      fm_e_notfile: 'non è un file normale.', fm_e_toobig: 'troppo grande per l\'editor (max 256 KiB): scaricalo.',
      fm_e_badreq: 'richiesta non valida.', fm_e_isdir: 'esiste una cartella con questo nome.', fm_e_exists: 'esiste già qui.',
      fm_e_nospace: 'spazio libero insufficiente.', fm_e_writefail: 'il CCA non è riuscito a completare l\'operazione.',
      fm_e_partial: 'trasferimento incompleto, riprova.', fm_e_leftover: 'copiato, ma l\'originale non si è potuto eliminare.',
      fm_e_same: 'origine e destinazione coincidono.', fm_e_intoself: 'una cartella non può stare dentro sé stessa.',
      fm_e_badmode: 'i permessi devono essere in ottale, es. 755.', fm_e_badowner: 'il proprietario deve essere utente o utente:gruppo.',
      fm_e_cross: 'richiesta rifiutata: apri questa pagina dall\'indirizzo del CCA.',
      fm_e_charset: 'il carattere "{0}" non esiste nella codifica di questo file ({1}).'
    },
    de: {
      fm_go_adv: 'Erweitert öffnen', fm_go: 'Los', fm_path_edit: 'Pfad eingeben',
      fm_up: 'Übergeordneter Ordner', fm_refresh: 'Neu laden',
      fm_upload: 'Hochladen', fm_mkdir: 'Neuer Ordner', fm_newfile: 'Neue Datei', fm_filter: 'Filtern',
      fm_sort_name: 'Name', fm_sort_size: 'Größe', fm_sort_date: 'Datum', fm_col_owner: 'Besitzer',
      fm_all: 'Alles auswählen', fm_menu: 'Aktionen für {0}', fm_close: 'Schließen',
      fm_copy: 'Kopieren', fm_cut: 'Ausschneiden', fm_perms: 'Rechte', fm_delete: 'Löschen', fm_clear_sel: 'Auswahl aufheben',
      fm_paste: 'Hier einfügen', fm_cancel: 'Abbrechen', fm_drop: 'Dateien zum Hochladen hier ablegen',
      fm_download: 'Herunterladen', fm_download_tgz: 'Als .tar.gz herunterladen', fm_edit: 'Bearbeiten', fm_rename: 'Umbenennen',
      fm_open: 'Öffnen', fm_save: 'Speichern', fm_create: 'Erstellen', fm_apply: 'Anwenden', fm_replace: 'Überschreiben',
      fm_selected: '{0} ausgewählt', fm_clip_copy: '{0} Element(e) kopieren', fm_clip_cut: '{0} Element(e) verschieben',
      fm_empty: 'Leerer Ordner', fm_nomatch: 'Kein Treffer',
      fm_ro: 'schreibgeschützt', fm_rw: 'beschreibbar', fm_free: '{0} von {1} frei',
      fm_folder_name: 'Ordnername', fm_file_name: 'Dateiname', fm_new_name: 'Neuer Name',
      fm_confirm_rm: '{0} löschen? Das kann nicht rückgängig gemacht werden.', fm_confirm_rm_n: '{0} Elemente löschen? Das kann nicht rückgängig gemacht werden.',
      fm_overwrite: '"{0}" existiert bereits. Überschreiben?',
      fm_csum_warn: '"{0}" ist eine Originaldatei von Tigo, die nachts per Prüfsumme kontrolliert wird. Überschreiben und die Prüfsumme anpassen? Ein Fehler hier kann das CCA lahmlegen.',
      fm_csum_badge: 'Tigo', fm_csum_tip: 'Originaldatei von Tigo: kann nicht gelöscht oder verschoben werden; beim Überschreiben wird die Prüfsumme angepasst.',
      fm_csum_dtip: 'Enthält Originaldateien von Tigo: kann nicht gelöscht oder verschoben werden.',
      fm_ours_tip: 'Teil von OpenCCA: Ohne ihn funktionieren Dashboard oder Recovery-Seite eventuell nicht mehr.',
      fm_ours_rm: 'Teil von OpenCCA: {0}. Ohne ihn funktionieren Dashboard oder Recovery-Seite eventuell nicht mehr.',
      fm_ours_mv: 'Das ist ein Teil von OpenCCA: Unter anderem Namen oder in einem anderen Ordner funktionieren Dashboard oder Recovery-Seite eventuell nicht mehr. Fortfahren?',
      fm_binary: '"{0}" ist keine Textdatei. Stattdessen herunterladen?',
      fm_modified: 'Geändert', fm_mixed: 'Gemischte Zeilenenden: Beim Speichern werden alle zu {0}',
      fm_discard_q: '"{0}" schließen und die Änderungen verlieren?', fm_discard: 'Änderungen verwerfen',
      fm_kept: 'Der Text ist noch hier.',
      fm_owner: 'Besitzer (Benutzer oder Benutzer:Gruppe)', fm_octal: 'Oktal', fm_recursive: 'Auch auf den Inhalt anwenden',
      fm_r: 'Lesen', fm_w: 'Schreiben', fm_x: 'Ausf.', fm_user: 'Besitzer', fm_group: 'Gruppe', fm_other: 'Andere',
      fm_special: 'Spezial',
      fm_done: 'Fertig', fm_uploaded: '{0} hochgeladen', fm_uploading: '{0} wird hochgeladen ({1}/{2})',
      fm_up_busy: 'Es läuft bereits ein Upload.',
      fm_saved: 'Gespeichert', fm_saved_csum: 'Gespeichert, Prüfsumme angepasst',
      fm_ffs_note: 'Neue Dateien unter /mnt/ffs sind erst im System-Backup, wenn es neu erstellt wird.',
      fm_noauth: 'Der Dateimanager gibt Root-Zugriff auf die Dateien des CCA und funktioniert deshalb nur, wenn das Panel mit einem Passwort geschützt ist. Festlegen unter Erweitert → Panel-Passwort.',
      fm_err: 'Fehler: {0}', fm_mode_cur: 'Aktuell: {0}',
      fm_e_net: 'das CCA antwortet nicht.', fm_e_badpath: 'ungültiger Pfad.', fm_e_badname: 'ungültiger Name.',
      fm_e_kernelfs: 'Systemordner, hier schreibgeschützt.', fm_e_readonly: 'dieser Bereich ist schreibgeschützt.',
      fm_e_system: 'Systemordner oder Einhängepunkt: nicht erlaubt.',
      fm_e_csumfile: 'Originaldatei von Tigo: Ohne sie würde die nächtliche Prüfung die Firmware wiederherstellen.',
      fm_e_csumdir: 'enthält Originaldateien von Tigo: Ohne sie würde die nächtliche Prüfung die Firmware wiederherstellen.',
      fm_e_csumwrite: 'Originaldatei von Tigo: Überschreiben muss bestätigt werden.',
      fm_e_csumfail: 'Datei geschrieben, aber Prüfsumme nicht angepasst. Vor 01:05 Uhr die Originaldatei zurücklegen, sonst stellt das CCA die Tigo-Firmware wieder her.',
      fm_e_notdir: 'Ordner nicht gefunden.', fm_e_denied: 'kann nicht geöffnet werden.', fm_e_notfound: 'nicht gefunden.',
      fm_e_notfile: 'keine normale Datei.', fm_e_toobig: 'zu groß für den Editor (max. 256 KiB): bitte herunterladen.',
      fm_e_badreq: 'ungültige Anfrage.', fm_e_isdir: 'ein Ordner mit diesem Namen existiert.', fm_e_exists: 'existiert hier bereits.',
      fm_e_nospace: 'nicht genug freier Speicher.', fm_e_writefail: 'das CCA konnte den Vorgang nicht abschließen.',
      fm_e_partial: 'Übertragung unvollständig, bitte erneut versuchen.', fm_e_leftover: 'kopiert, aber das Original konnte nicht gelöscht werden.',
      fm_e_same: 'Quelle und Ziel sind gleich.', fm_e_intoself: 'ein Ordner kann nicht in sich selbst liegen.',
      fm_e_badmode: 'Rechte müssen oktal sein, z. B. 755.', fm_e_badowner: 'Besitzer muss Benutzer oder Benutzer:Gruppe sein.',
      fm_e_cross: 'Anfrage abgelehnt: Diese Seite über die Adresse des CCA öffnen.',
      fm_e_charset: 'das Zeichen "{0}" gibt es in der Kodierung dieser Datei nicht ({1}).'
    },
    fr: {
      fm_go_adv: 'Ouvrir Avancé', fm_go: 'Aller', fm_path_edit: 'Saisir un chemin',
      fm_up: 'Dossier parent', fm_refresh: 'Recharger',
      fm_upload: 'Envoyer', fm_mkdir: 'Nouveau dossier', fm_newfile: 'Nouveau fichier', fm_filter: 'Filtrer',
      fm_sort_name: 'Nom', fm_sort_size: 'Taille', fm_sort_date: 'Date', fm_col_owner: 'Propriétaire',
      fm_all: 'Tout sélectionner', fm_menu: 'Actions pour {0}', fm_close: 'Fermer',
      fm_copy: 'Copier', fm_cut: 'Couper', fm_perms: 'Permissions', fm_delete: 'Supprimer', fm_clear_sel: 'Désélectionner',
      fm_paste: 'Coller ici', fm_cancel: 'Annuler', fm_drop: 'Déposer ici les fichiers à envoyer',
      fm_download: 'Télécharger', fm_download_tgz: 'Télécharger en .tar.gz', fm_edit: 'Modifier', fm_rename: 'Renommer',
      fm_open: 'Ouvrir', fm_save: 'Enregistrer', fm_create: 'Créer', fm_apply: 'Appliquer', fm_replace: 'Remplacer',
      fm_selected: '{0} sélectionné(s)', fm_clip_copy: 'Copier {0} élément(s)', fm_clip_cut: 'Déplacer {0} élément(s)',
      fm_empty: 'Dossier vide', fm_nomatch: 'Aucun résultat',
      fm_ro: 'lecture seule', fm_rw: 'lecture-écriture', fm_free: '{0} libres sur {1}',
      fm_folder_name: 'Nom du dossier', fm_file_name: 'Nom du fichier', fm_new_name: 'Nouveau nom',
      fm_confirm_rm: 'Supprimer {0} ? Cette action est définitive.', fm_confirm_rm_n: 'Supprimer {0} éléments ? Cette action est définitive.',
      fm_overwrite: '"{0}" existe déjà. Le remplacer ?',
      fm_csum_warn: '"{0}" est un fichier d\'origine Tigo, protégé par le contrôle nocturne des sommes. Le remplacer et mettre à jour sa somme de contrôle ? Une erreur ici peut bloquer le CCA.',
      fm_csum_badge: 'Tigo', fm_csum_tip: 'Fichier d\'origine Tigo : impossible de le supprimer ou de le déplacer ; le remplacer met à jour sa somme de contrôle.',
      fm_csum_dtip: 'Contient des fichiers d\'origine Tigo : impossible de le supprimer ou de le déplacer.',
      fm_ours_tip: 'Fait partie d\'OpenCCA : sans lui, le tableau de bord ou la page de secours peut ne plus fonctionner.',
      fm_ours_rm: 'Fait partie d\'OpenCCA : {0}. Sans cela, le tableau de bord ou la page de secours peut ne plus fonctionner.',
      fm_ours_mv: 'Cela fait partie d\'OpenCCA : sous un autre nom ou dans un autre dossier, le tableau de bord ou la page de secours peut ne plus fonctionner. Continuer ?',
      fm_binary: '"{0}" n\'est pas un fichier texte. Le télécharger ?',
      fm_modified: 'Modifié', fm_mixed: 'Fins de ligne mélangées : l\'enregistrement les met toutes en {0}',
      fm_discard_q: 'Fermer "{0}" et perdre les modifications ?', fm_discard: 'Abandonner les modifications',
      fm_kept: 'Le texte est toujours là.',
      fm_owner: 'Propriétaire (utilisateur ou utilisateur:groupe)', fm_octal: 'Octal', fm_recursive: 'Appliquer aussi au contenu',
      fm_r: 'Lecture', fm_w: 'Écriture', fm_x: 'Exéc.', fm_user: 'Propriétaire', fm_group: 'Groupe', fm_other: 'Autres',
      fm_special: 'Spécial',
      fm_done: 'Terminé', fm_uploaded: '{0} envoyé', fm_uploading: 'Envoi de {0} ({1}/{2})',
      fm_up_busy: 'Un envoi est déjà en cours.',
      fm_saved: 'Enregistré', fm_saved_csum: 'Enregistré, somme de contrôle mise à jour',
      fm_ffs_note: 'Les fichiers ajoutés sous /mnt/ffs n\'entrent dans la sauvegarde système que lorsqu\'elle est refaite.',
      fm_noauth: 'Le gestionnaire de fichiers donne un accès root aux fichiers du CCA : il ne fonctionne donc que si le panneau est protégé par un mot de passe. À définir dans Avancé → Mot de passe du panneau.',
      fm_err: 'Erreur : {0}', fm_mode_cur: 'Actuelles : {0}',
      fm_e_net: 'le CCA ne répond pas.', fm_e_badpath: 'chemin non valide.', fm_e_badname: 'nom non valide.',
      fm_e_kernelfs: 'dossier système, ici en lecture seule.', fm_e_readonly: 'cette zone est en lecture seule.',
      fm_e_system: 'dossier système ou point de montage : non autorisé.',
      fm_e_csumfile: 'fichier d\'origine Tigo : sans lui, le contrôle nocturne restaurerait le firmware.',
      fm_e_csumdir: 'contient des fichiers d\'origine Tigo : sans eux, le contrôle nocturne restaurerait le firmware.',
      fm_e_csumwrite: 'fichier d\'origine Tigo : une confirmation est nécessaire pour le remplacer.',
      fm_e_csumfail: 'fichier écrit, mais somme de contrôle non mise à jour. Remettre le fichier d\'origine avant 01:05, sinon le CCA restaure le firmware Tigo.',
      fm_e_notdir: 'dossier introuvable.', fm_e_denied: 'ouverture impossible.', fm_e_notfound: 'introuvable.',
      fm_e_notfile: 'ce n\'est pas un fichier ordinaire.', fm_e_toobig: 'trop grand pour l\'éditeur (256 KiB max.) : à télécharger.',
      fm_e_badreq: 'requête non valide.', fm_e_isdir: 'un dossier porte déjà ce nom.', fm_e_exists: 'existe déjà ici.',
      fm_e_nospace: 'espace libre insuffisant.', fm_e_writefail: 'le CCA n\'a pas pu terminer l\'opération.',
      fm_e_partial: 'transfert incomplet, à recommencer.', fm_e_leftover: 'copié, mais l\'original n\'a pas pu être supprimé.',
      fm_e_same: 'la source et la destination sont identiques.', fm_e_intoself: 'un dossier ne peut pas aller dans lui-même.',
      fm_e_badmode: 'les permissions doivent être en octal, p. ex. 755.', fm_e_badowner: 'le propriétaire doit être utilisateur ou utilisateur:groupe.',
      fm_e_cross: 'requête refusée : ouvrir cette page depuis l\'adresse du CCA.',
      fm_e_charset: 'le caractère "{0}" n\'existe pas dans l\'encodage de ce fichier ({1}).'
    },
    es: {
      fm_go_adv: 'Abrir Avanzado', fm_go: 'Ir', fm_path_edit: 'Escribir una ruta',
      fm_up: 'Carpeta superior', fm_refresh: 'Recargar',
      fm_upload: 'Subir', fm_mkdir: 'Nueva carpeta', fm_newfile: 'Nuevo archivo', fm_filter: 'Filtrar',
      fm_sort_name: 'Nombre', fm_sort_size: 'Tamaño', fm_sort_date: 'Fecha', fm_col_owner: 'Propietario',
      fm_all: 'Seleccionar todo', fm_menu: 'Acciones para {0}', fm_close: 'Cerrar',
      fm_copy: 'Copiar', fm_cut: 'Cortar', fm_perms: 'Permisos', fm_delete: 'Eliminar', fm_clear_sel: 'Quitar selección',
      fm_paste: 'Pegar aquí', fm_cancel: 'Cancelar', fm_drop: 'Suelte aquí los archivos para subirlos',
      fm_download: 'Descargar', fm_download_tgz: 'Descargar .tar.gz', fm_edit: 'Editar', fm_rename: 'Renombrar',
      fm_open: 'Abrir', fm_save: 'Guardar', fm_create: 'Crear', fm_apply: 'Aplicar', fm_replace: 'Sobrescribir',
      fm_selected: '{0} seleccionados', fm_clip_copy: 'Copiar {0} elemento(s)', fm_clip_cut: 'Mover {0} elemento(s)',
      fm_empty: 'Carpeta vacía', fm_nomatch: 'Sin resultados',
      fm_ro: 'solo lectura', fm_rw: 'lectura y escritura', fm_free: '{0} libres de {1}',
      fm_folder_name: 'Nombre de la carpeta', fm_file_name: 'Nombre del archivo', fm_new_name: 'Nuevo nombre',
      fm_confirm_rm: '¿Eliminar {0}? No se puede deshacer.', fm_confirm_rm_n: '¿Eliminar {0} elementos? No se puede deshacer.',
      fm_overwrite: '"{0}" ya existe. ¿Sobrescribirlo?',
      fm_csum_warn: '"{0}" es un archivo original de Tigo protegido por el control nocturno de sumas. ¿Sobrescribirlo y actualizar su suma de control? Un error aquí puede bloquear el CCA.',
      fm_csum_badge: 'Tigo', fm_csum_tip: 'Archivo original de Tigo: no se puede eliminar ni mover; al sobrescribirlo se actualiza su suma de control.',
      fm_csum_dtip: 'Contiene archivos originales de Tigo: no se puede eliminar ni mover.',
      fm_ours_tip: 'Forma parte de OpenCCA: sin él, el panel o la página de recuperación pueden dejar de funcionar.',
      fm_ours_rm: 'Forma parte de OpenCCA: {0}. Sin ello, el panel o la página de recuperación pueden dejar de funcionar.',
      fm_ours_mv: 'Esto forma parte de OpenCCA: con otro nombre o en otra carpeta, el panel o la página de recuperación pueden dejar de funcionar. ¿Continuar?',
      fm_binary: '"{0}" no es un archivo de texto. ¿Descargarlo?',
      fm_modified: 'Modificado', fm_mixed: 'Finales de línea mezclados: al guardar pasan todos a {0}',
      fm_discard_q: '¿Cerrar "{0}" y perder los cambios?', fm_discard: 'Descartar cambios',
      fm_kept: 'El texto sigue aquí.',
      fm_owner: 'Propietario (usuario o usuario:grupo)', fm_octal: 'Octal', fm_recursive: 'Aplicar también al contenido',
      fm_r: 'Lectura', fm_w: 'Escritura', fm_x: 'Ejec.', fm_user: 'Propietario', fm_group: 'Grupo', fm_other: 'Otros',
      fm_special: 'Especiales',
      fm_done: 'Hecho', fm_uploaded: '{0} subido', fm_uploading: 'Subiendo {0} ({1}/{2})',
      fm_up_busy: 'Ya hay una subida en curso.',
      fm_saved: 'Guardado', fm_saved_csum: 'Guardado, suma de control actualizada',
      fm_ffs_note: 'Los archivos añadidos en /mnt/ffs no entran en la copia del sistema hasta que se rehace.',
      fm_noauth: 'El gestor de archivos da acceso root a los archivos del CCA, por eso solo funciona si el panel está protegido con contraseña. Se define en Avanzado → Contraseña del panel.',
      fm_err: 'Error: {0}', fm_mode_cur: 'Actuales: {0}',
      fm_e_net: 'el CCA no responde.', fm_e_badpath: 'ruta no válida.', fm_e_badname: 'nombre no válido.',
      fm_e_kernelfs: 'carpeta del sistema, aquí solo de lectura.', fm_e_readonly: 'esta zona es de solo lectura.',
      fm_e_system: 'carpeta del sistema o punto de montaje: no permitido.',
      fm_e_csumfile: 'archivo original de Tigo: sin él, el control nocturno restauraría el firmware.',
      fm_e_csumdir: 'contiene archivos originales de Tigo: sin ellos, el control nocturno restauraría el firmware.',
      fm_e_csumwrite: 'archivo original de Tigo: hay que confirmar para sobrescribirlo.',
      fm_e_csumfail: 'archivo escrito, pero su suma de control no se actualizó. Hay que reponer el archivo original antes de la 01:05; si no, el CCA restaura el firmware de Tigo.',
      fm_e_notdir: 'carpeta no encontrada.', fm_e_denied: 'no se puede abrir.', fm_e_notfound: 'no encontrado.',
      fm_e_notfile: 'no es un archivo normal.', fm_e_toobig: 'demasiado grande para el editor (máx. 256 KiB): hay que descargarlo.',
      fm_e_badreq: 'solicitud no válida.', fm_e_isdir: 'existe una carpeta con ese nombre.', fm_e_exists: 'ya existe aquí.',
      fm_e_nospace: 'no hay espacio libre suficiente.', fm_e_writefail: 'el CCA no pudo completar la operación.',
      fm_e_partial: 'transferencia incompleta, hay que repetirla.', fm_e_leftover: 'copiado, pero no se pudo eliminar el original.',
      fm_e_same: 'el origen y el destino son iguales.', fm_e_intoself: 'una carpeta no puede ir dentro de sí misma.',
      fm_e_badmode: 'los permisos deben ir en octal, p. ej. 755.', fm_e_badowner: 'el propietario debe ser usuario o usuario:grupo.',
      fm_e_cross: 'solicitud rechazada: abra esta página desde la dirección del CCA.',
      fm_e_charset: 'el carácter "{0}" no existe en la codificación de este archivo ({1}).'
    }
  };
  if (window.OC_LANGS) {
    Object.keys(STR).forEach(function (l) {
      if (!window.OC_LANGS[l]) { return; }
      Object.keys(STR[l]).forEach(function (k) { window.OC_LANGS[l][k] = STR[l][k]; });
    });
  }
  function T(k, a, b, c) { return window.t ? window.t(k, a, b, c) : k; }

  /* ---------- helpers ---------------------------------------------------- */
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text !== undefined) { e.textContent = text; }
    return e;
  }
  function toast(m, k, ms) { if (window.OpenCCA) { window.OpenCCA.toast(m, k, ms); } }
  function join(dir, name) { return (dir === '/' ? '' : dir) + '/' + name; }
  function parent(p) { var i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); }
  function base(p) { return p.slice(p.lastIndexOf('/') + 1); }
  function fmtSize(n) {
    if (n < 1024) { return n + ' B'; }
    var u = ['KiB', 'MiB', 'GiB', 'TiB'], i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
    return (n < 10 ? n.toFixed(1) : Math.round(n)) + ' ' + u[i];
  }
  function fmtDate(s) {
    var d = new Date(s * 1000), p = function (x) { return (x < 10 ? '0' : '') + x; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function qs(o) {
    return Object.keys(o).filter(function (k) { return o[k] !== undefined && o[k] !== null; })
      .map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&');
  }
  // files.cgi answers with a stable code: say it in the page language, and fall
  // back to the English message of the CCA for a code this page does not know.
  function errText(d, name) {
    var code = (d && d.code) || '', key = code === 'noauth' ? 'fm_noauth' : 'fm_e_' + code;
    var s = code ? T(key) : key;
    if (s === key) { s = (d && d.message) || '?'; }
    return T('fm_err', (name ? name + ': ' : '') + s);
  }
  function netErr() { return { ok: false, code: 'net' }; }
  function asJSON(r) {
    return r.json().catch(function () { return { ok: false, message: 'HTTP ' + r.status }; });
  }

  function getJSON(params) {
    return fetch(API + '?' + qs(params), { cache: 'no-store', credentials: 'same-origin' }).then(asJSON);
  }
  function post(params) {
    return fetch(API + '?' + qs(params), {
      method: 'POST', credentials: 'same-origin',
      headers: { 'X-Confirm': '1', 'Content-Type': 'application/octet-stream' }, body: ''
    }).then(asJSON, netErr);
  }
  function upload(params, blob, onProgress) {
    return new Promise(function (resolve) {
      var x = new XMLHttpRequest();
      x.open('POST', API + '?' + qs(params));
      x.setRequestHeader('X-Confirm', '1');
      x.setRequestHeader('Content-Type', 'application/octet-stream');
      if (x.upload && onProgress) {
        x.upload.onprogress = function (e) { if (e.lengthComputable) { onProgress(e.loaded / e.total); } };
      }
      x.onload = function () {
        var d; try { d = JSON.parse(x.responseText); } catch (e) { d = { ok: false, message: 'HTTP ' + x.status }; }
        resolve(d);
      };
      x.onerror = function () { resolve(netErr()); };
      x.send(blob);
    });
  }
  function download(p) { location.href = API + '?' + qs({ view: 'download', path: p }); }

  /* ---------- icons ------------------------------------------------------ */
  var SVG = {
    dir: '<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>',
    file: '<path d="M6 3h8l5 5v11.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3z"/><path d="M14 3v5h5"/>',
    text: '<path d="M6 3h8l5 5v11.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3z"/><path d="M14 3v5h5M8.5 13h7M8.5 17h5"/>',
    code: '<path d="M6 3h8l5 5v11.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3z"/><path d="M10 12l-2 2.5 2 2.5M14 12l2 2.5-2 2.5"/>',
    zip: '<path d="M4 8.5h16v10a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z"/><path d="M3 4.5h18v4H3zM10 12.5h4"/>',
    img: '<rect x="3.5" y="5" width="17" height="14" rx="1.6"/><circle cx="8.7" cy="10" r="1.6"/><path d="M4 17l4.8-4 3.4 2.8L15.5 12l5 5"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    dev: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    reload: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/>',
    pen: '<path d="M4 20l1-4L16.5 4.5a1.8 1.8 0 0 1 2.6 0l.4.4a1.8 1.8 0 0 1 0 2.6L8 19z"/><path d="M14.5 6.5l3 3"/>',
    upload: '<path d="M12 16V5M7.5 9.5L12 5l4.5 4.5M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16"/>',
    mkdir: '<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/><path d="M12 11v5M9.5 13.5h5"/>',
    newfile: '<path d="M6 3h8l5 5v11.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3z"/><path d="M14 3v5h5M12 11.5v5M9.5 14h5"/>'
  };
  // Only fixed strings from the table above reach innerHTML.
  function icon(name, cls) {
    var s = el('span', cls || 'fm-svg');
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + SVG[name] + '</svg>';
    return s;
  }
  function kindOf(e) {
    if (isDirLike(e)) { return 'dir'; }
    if (e.t === 'l') { return 'link'; }
    if (e.t !== 'f') { return 'dev'; }
    if (/\.(t?gz|tar|zip|bz2|xz|7z|img|enc|ipk|bin)$/i.test(e.n)) { return 'zip'; }
    if (/\.(png|jpe?g|gif|svg|webp|ico|bmp)$/i.test(e.n)) { return 'img'; }
    if (/\.(sh|cgi|js|css|html?|py|lua|php|json|xml)$/i.test(e.n) || /x/.test(e.p)) { return 'code'; }
    if (/\.(txt|log|conf|cfg|ini|csv|md|lst|dat)$/i.test(e.n)) { return 'text'; }
    return 'file';
  }

  /* ---------- state ------------------------------------------------------ */
  // S.path is the folder on screen. It changes only when its listing arrives,
  // so an action always applies to the files the user sees.
  var S = {
    path: '/mnt/ffs', data: null, sel: {}, clip: null, sort: 'n', desc: false, filter: '',
    seq: 0, going: null
  };
  var FALLBACK = '/mnt/ffs';
  var DESC_FIRST = { n: false, s: true, m: false, u: false, mt: true };
  try {
    var saved = localStorage.getItem('opencca.fm.path');
    if (saved && saved.charAt(0) === '/') { S.path = saved; }
    var so = (localStorage.getItem('opencca.fm.sort') || '').split(':');
    if (DESC_FIRST.hasOwnProperty(so[0])) { S.sort = so[0]; S.desc = so[1] === 'desc'; }
    var m = /[?&]path=([^&]*)/.exec(location.search);
    if (m) { S.path = decodeURIComponent(m[1]) || '/'; }
  } catch (e) { /* ignore */ }

  var QUICK = ['/', '/mnt/ffs', '/mnt/ffs/etc', '/mnt/ffs/sbin', '/mnt/ffs/www/opencca', '/mnt/usb', '/tmp', '/var/log'];

  // Files installed by OpenCCA: 1 = one of them, 2 = a folder that holds some.
  // The CCA lets you remove them, so the page says what that would break.
  var OURS = /^\/mnt\/ffs\/(www\/opencca|recovery-www|data\/opencca|sbin\/(opencca_|cca_|cca-recovery)|etc\/opencca|etc\/rc\.swud|etc\/rc\.d\/(disabled\/)?S(009_RecoveryHTTP|083_OpenCCA|084_Tailscale|085_FTP|086_MQTT))/;
  var OUR_PARENTS = /^\/mnt\/ffs\/(www|data|sbin|etc|etc\/rc\.d|etc\/rc\.d\/disabled)$/;
  function ours(real) { return OURS.test(real) ? 1 : OUR_PARENTS.test(real) ? 2 : 0; }
  function realOf(e) { return join((S.data && S.data.real) || S.path, e.n); }

  /* ---------- dialogs ---------------------------------------------------- */
  // Each call opens its own <dialog>, so a question can sit on top of the editor.
  // opts: danger, wide, noOk;
  //   onOk(): promise; a false value keeps the dialog open, a rejection shows its message in it;
  //   canCancel(): promise; a false value keeps the dialog open.
  var stack = [];
  function dialog(title, body, okText, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var d = el('dialog', 'fm-dlg' + (opts.wide ? ' wide' : ''));
      var form = el('form'), box = el('div'), row = el('div', 'btn-row fm-dlg-btns');
      var err = el('p', 'fm-dlg-err');
      err.setAttribute('role', 'alert'); err.hidden = true;
      form.appendChild(el('h3', '', title));
      if (typeof body === 'string') { box.appendChild(el('p', 'fm-dlg-text', body)); } else if (body) { box.appendChild(body); }
      form.appendChild(box); form.appendChild(err);
      var no = el('button', 'btn', opts.noOk ? T('fm_close') : T('fm_cancel')); no.type = 'button';
      row.appendChild(no);
      var ok = el('button', 'btn ' + (opts.danger ? 'danger' : 'accent'), okText || 'OK'); ok.type = 'submit';
      if (!opts.noOk) { row.appendChild(ok); }
      form.appendChild(row); d.appendChild(form); document.body.appendChild(d);

      var done = false, busy = false, asking = false;
      function error(m) { err.textContent = m || ''; err.hidden = !m; }
      function finish(v) {
        if (done) { return; }
        done = true;
        stack.splice(stack.indexOf(ui), 1);
        if (d.close) { d.close(); }
        d.remove(); resolve(v);
      }
      function cancel() {
        if (done || busy || asking) { return; }
        if (!opts.canCancel) { finish(false); return; }
        asking = true;
        opts.canCancel().then(function (yes) { asking = false; if (yes) { finish(false); } });
      }
      function submit() {
        if (done || busy || asking || opts.noOk) { return; }
        if (!opts.onOk) { finish(true); return; }
        busy = true; error(''); ok.classList.add('is-busy');
        opts.onOk().then(function (v) { if (v) { finish(v); } }, function (e) { error(e.message); })
          .then(function () { busy = false; ok.classList.remove('is-busy'); });
      }
      function show() { if (d.showModal) { d.showModal(); } else { d.setAttribute('open', ''); } }
      var ui = { cancel: cancel, submit: submit };
      stack.push(ui);
      no.onclick = cancel;
      form.addEventListener('submit', function (ev) { ev.preventDefault(); submit(); });
      d.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cancel(); }
        if (opts.saveKey && (ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === 's') { ev.preventDefault(); submit(); }
      });
      d.addEventListener('cancel', function (ev) { ev.preventDefault(); cancel(); });
      // The browser may close it without asking (second Escape, back gesture): bring it back.
      d.addEventListener('close', function () { if (!done) { show(); cancel(); } });
      show();
      var f = box.querySelector('input,textarea');
      if (f) { setTimeout(function () { f.focus(); if (f.select && f.type === 'text') { f.select(); } }, 30); }
    });
  }
  function confirmDlg(text, okText, danger) {
    return dialog(T('fm_title'), text, okText, { danger: danger });
  }
  // Asks for a name and runs ACT(name) -> server answer; an error keeps the
  // dialog open with the text still there. Resolves with the name or null.
  function nameDlg(title, label, value, okText, act) {
    var wrap = el('label', 'field'), inp = el('input'), n = null;
    wrap.appendChild(el('span', '', label));
    inp.type = 'text'; inp.value = value; inp.spellcheck = false; inp.autocapitalize = 'off'; inp.autocomplete = 'off';
    wrap.appendChild(inp);
    return dialog(title, wrap, okText, { onOk: function () {
      n = inp.value.trim();
      if (!validName(n)) { return Promise.reject(new Error(errText({ code: 'badname' }))); }
      if (n === value) { return Promise.resolve(true); }
      return act(n).then(function (d) { if (!d.ok) { throw new Error(errText(d)); } return true; });
    } }).then(function (ok) { return ok && n !== value ? n : null; });
  }
  function validName(n) {
    return n && n !== '.' && n !== '..' && n.indexOf('/') < 0 && !/[\x00-\x1f\\]/.test(n);
  }

  /* ---------- listing ---------------------------------------------------- */
  // load(path, push): open a folder. A newer call wins over a slower older one.
  function load(path, push) {
    var my = ++S.seq, first = !S.data;
    S.going = path;
    $('fm-ui').classList.add('is-moving');
    return window.OpenCCA.busy(getJSON({ view: 'list', path: path })).then(function (d) {
      if (my !== S.seq) { return; }
      settle();
      if (d.ok) {
        window.OpenCCA.loaded();
        $('fm-locked').hidden = true; $('fm-ui').hidden = false;
        if (d.path !== S.path) { S.sel = {}; S.filter = ''; $('fm-filter').value = ''; }
        S.data = d; S.path = d.path;
        // keep the selection across a refresh, minus what is gone
        var was = S.sel; S.sel = {};
        d.entries.forEach(function (e) { if (was[e.n]) { S.sel[e.n] = e; } });
        try { localStorage.setItem('opencca.fm.path', S.path); } catch (e) { /* ignore */ }
        remember(push);
        render();
        return;
      }
      if (d.code === 'noauth') { window.OpenCCA.loaded(); locked(); return; }
      toast(errText(d, path), 'bad', 5000);
      // The remembered folder may be gone (USB stick removed): start from a sure one.
      if (first && path !== FALLBACK) { return load(FALLBACK); }
      if (first) { window.OpenCCA.loaded(); $('fm-ui').hidden = false; S.data = { path: path, entries: [], ro: 1 }; render(); }
      remember();
    }).catch(function () {
      if (my !== S.seq) { return; }
      settle();
      if (window.OpenCCA.loadFailed()) { setTimeout(function () { if (my === S.seq) { load(path, push); } }, 5000); return; }
      toast(errText(netErr()), 'bad');
      remember();
    });
  }
  function settle() { S.going = null; $('fm-ui').classList.remove('is-moving'); }
  function go(path) { closePathEdit(); return load(path, true); }
  // Refresh the folder on screen, unless the user is already leaving it.
  function reload() { return S.going ? Promise.resolve() : load(S.path); }

  // One history entry per folder, so the browser's Back button works.
  function remember(push) {
    var st = { fm: S.path }, url = location.pathname + '?path=' + encodeURIComponent(S.path);
    try {
      if (push && (history.state || {}).fm !== S.path) { history.pushState(st, '', url); }
      else { history.replaceState(st, '', url); }
    } catch (e) { /* ignore */ }
  }
  // The editor gets an entry of its own: Back asks to close it, and never leaves
  // the page with unsaved text.
  var leavingEntry = null;
  function pushDialogEntry() {
    try { history.pushState({ fm: S.path, dlg: 1 }, '', location.href); } catch (e) { /* ignore */ }
  }
  function dropDialogEntry() {
    return new Promise(function (resolve) {
      if (!(history.state || {}).dlg) { resolve(); return; }
      leavingEntry = function () { leavingEntry = null; resolve(); };
      history.back();
      setTimeout(function () { if (leavingEntry) { leavingEntry(); } }, 500);
    });
  }
  function onPop(ev) {
    var p = (ev.state || {}).fm;
    if (leavingEntry) { leavingEntry(); return; }
    if (stack.length) {   // Back closes the open dialog, not the folder under it
      pushDialogEntry();
      stack[stack.length - 1].cancel();
      return;
    }
    closeMenu();
    if (p) { load(p); }
  }

  function locked() {
    $('fm-ui').hidden = true; $('fm-locked').hidden = false;
    $('fm-locked-msg').textContent = T('fm_noauth');
  }

  function byName(a, b) { return a.n.localeCompare(b.n, undefined, { numeric: true, sensitivity: 'base' }); }
  function sorted() {
    var list = (S.data.entries || []).slice(), f = S.filter.toLowerCase(), key = S.sort;
    if (f) { list = list.filter(function (e) { return e.n.toLowerCase().indexOf(f) >= 0; }); }
    list.sort(function (a, b) {
      var da = isDirLike(a), db = isDirLike(b), r;
      if (da !== db) { return da ? -1 : 1; }
      if (key === 's') { r = da ? 0 : a.s - b.s; }
      else if (key === 'mt') { r = a.mt - b.mt; }
      else if (key === 'm') { r = parseInt(a.m, 8) - parseInt(b.m, 8); }
      else if (key === 'u') { r = (a.u + ':' + a.g).localeCompare(b.u + ':' + b.g); }
      else { r = byName(a, b); }
      return (S.desc ? -r : r) || byName(a, b);
    });
    return list;
  }
  function sortBy(key) {
    if (key === S.sort) { S.desc = !S.desc; } else { S.sort = key; S.desc = DESC_FIRST[key]; }
    try { localStorage.setItem('opencca.fm.sort', S.sort + (S.desc ? ':desc' : ':asc')); } catch (e) { /* ignore */ }
    render();
  }

  function render() {
    var d = S.data;

    // path: every part opens its folder
    var cr = $('fm-crumbs'); cr.textContent = '';
    var parts = S.path.split('/').filter(Boolean), acc = '';
    function crumb(label, target, last) {
      var a = el('a', last ? 'on' : '', label);
      a.href = '?path=' + encodeURIComponent(target);
      if (last) { a.setAttribute('aria-current', 'location'); }
      a.onclick = function (e) { if (e.metaKey || e.ctrlKey || e.shiftKey) { return; } e.preventDefault(); go(target); };
      cr.appendChild(a);
    }
    crumb('/', '/', !parts.length);
    parts.forEach(function (p, i) {
      acc += '/' + p;
      if (i) { cr.appendChild(el('span', 'fm-sep', '/')); }
      crumb(p, acc, i === parts.length - 1);
    });
    cr.scrollLeft = cr.scrollWidth;
    $('fm-up').disabled = S.path === '/';
    document.querySelectorAll('#fm-quick [data-path]').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-path') === S.path);
    });

    // where the folder lives and how much room is left
    var info = $('fm-info'); info.textContent = '';
    if (d.fs) {
      info.appendChild(el('span', 'fm-rw ' + (d.ro ? 'ro' : 'rw'), d.ro ? T('fm_ro') : T('fm_rw')));
      if (d.total) {
        var g = el('span', 'fm-gauge'), gi = el('i'), used = 100 - d.avail * 100 / d.total;
        gi.style.width = Math.max(2, Math.min(100, used)) + '%';
        if (used > 90) { gi.className = 'full'; }
        g.appendChild(gi); info.appendChild(g);
        info.appendChild(el('span', '', T('fm_free', fmtSize(d.avail * 1024), fmtSize(d.total * 1024))));
      }
      info.appendChild(el('span', 'fm-dim', d.fs + ' · ' + d.mnt));
      if (d.real && d.real !== d.path) { info.appendChild(el('span', 'fm-dim', '→ ' + d.real)); }
      if ((d.real || '').indexOf('/mnt/ffs') === 0 && !d.ro) { info.appendChild(el('span', 'fm-dim fm-note', T('fm_ffs_note'))); }
    }
    ['fm-upload-btn', 'fm-mkdir', 'fm-newfile', 'fm-paste'].forEach(function (id) { $(id).disabled = !!d.ro; });

    document.querySelectorAll('#fm-head [data-sort]').forEach(function (h) {
      var on = h.getAttribute('data-sort') === S.sort;
      h.classList.toggle('on', on); h.classList.toggle('desc', on && S.desc);
      h.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    var box = $('fm-list'), list = sorted(); box.textContent = '';
    if (!list.length) {
      box.appendChild(el('div', 'fm-empty', (d.entries || []).length ? T('fm_nomatch') : T('fm_empty')));
    }
    list.forEach(function (e) { box.appendChild(row(e)); });
    renderSel(); renderClip();
  }

  function isDirLike(e) { return e.t === 'd' || (e.t === 'l' && !!e.ld); }
  function isFileLike(e) { return e.t === 'f' || (e.t === 'l' && !e.ld); }
  function isText(e) { return isFileLike(e) && e.s <= EDIT_MAX; }

  function row(e) {
    var p = join(S.path, e.n);
    var r = el('div', 'fm-row' + (S.sel[e.n] ? ' sel' : ''));

    var cl = el('label', 'fm-cbl'), cb = el('input');
    cb.type = 'checkbox'; cb.checked = !!S.sel[e.n]; cb.className = 'fm-cb';
    cb.setAttribute('aria-label', e.n);
    cb.onchange = function () {
      if (cb.checked) { S.sel[e.n] = e; } else { delete S.sel[e.n]; }
      r.classList.toggle('sel', cb.checked); renderSel();
    };
    cl.appendChild(cb); r.appendChild(cl);

    var kind = kindOf(e), nm = el('div', 'fm-name');
    nm.appendChild(icon(kind, 'fm-ic k-' + kind));
    var tx = el('div', 'fm-nt'), line = el('div', 'fm-nl');
    var a = el('a', '', e.n); a.href = '#';
    a.onclick = function (ev) { ev.preventDefault(); open(e, p); };
    line.appendChild(a);
    if (e.k) {
      var bd = el('span', 'fm-tag tigo', T('fm_csum_badge'));
      bd.title = e.k === 1 ? T('fm_csum_tip') : T('fm_csum_dtip');
      line.appendChild(bd);
    } else if (ours(realOf(e)) === 1) {
      var bo = el('span', 'fm-tag ours', 'OpenCCA');
      bo.title = T('fm_ours_tip');
      line.appendChild(bo);
    }
    if (e.t === 'l') { line.appendChild(el('span', 'fm-lt', '→ ' + e.lt)); }
    tx.appendChild(line);
    // narrow screens: the columns that do not fit go under the name
    tx.appendChild(el('div', 'fm-sub', (isDirLike(e) ? '' : fmtSize(e.s) + ' · ') + fmtDate(e.mt) + ' · ' + e.m));
    nm.appendChild(tx); r.appendChild(nm);

    r.appendChild(el('span', 'fm-size', isDirLike(e) ? '' : fmtSize(e.s)));
    var pm = el(S.data.ro ? 'span' : 'button', 'fm-perm', e.p + ' ' + e.m);
    pm.title = T('fm_perms');
    if (!S.data.ro) { pm.type = 'button'; pm.onclick = function () { permDialog([e]); }; }
    r.appendChild(pm);
    r.appendChild(el('span', 'fm-own', e.u + ':' + e.g));
    r.appendChild(el('span', 'fm-date', fmtDate(e.mt)));

    var mb = el('button', 'btn fm-sm fm-more', '⋯'); mb.type = 'button';
    mb.setAttribute('aria-label', T('fm_menu', e.n));
    mb.onclick = function (ev) { ev.stopPropagation(); menu(mb, e, p); };
    r.appendChild(mb);
    return r;
  }

  function open(e, p) {
    if (isDirLike(e)) { go(p); return; }
    if (isText(e)) { editFile(p, e); return; }
    download(p);
  }

  /* ---------- path as text ---------------------------------------------- */
  function openPathEdit() {
    $('fm-crumbs').hidden = true; $('fm-pathedit').hidden = true; $('fm-pathform').hidden = false;
    $('fm-path').value = S.path; $('fm-path').focus(); $('fm-path').select();
  }
  function closePathEdit() {
    $('fm-pathform').hidden = true; $('fm-crumbs').hidden = false; $('fm-pathedit').hidden = false;
  }

  /* ---------- context menu ---------------------------------------------- */
  var menuEl = null;
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
  document.addEventListener('click', closeMenu);
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { closeMenu(); } });

  function menu(anchor, e, p) {
    closeMenu();
    var ro = !!S.data.ro;
    var items = [];
    if (isDirLike(e)) { items.push([T('fm_open'), function () { go(p); }]); }
    if (isFileLike(e)) {
      if (isText(e)) { items.push([T(ro ? 'fm_open' : 'fm_edit'), function () { editFile(p, e); }]); }
      items.push([T('fm_download'), function () { download(p); }]);
    }
    if (e.t === 'd') { items.push([T('fm_download_tgz'), function () { download(p); }]); }
    items.push([T('fm_copy'), function () { setClip('cp', [e]); }]);
    if (!ro) {
      if (!e.k) { items.push([T('fm_cut'), function () { setClip('mv', [e]); }]); }
      if (!e.k) { items.push([T('fm_rename'), function () { renameItem(e); }]); }
      items.push([T('fm_perms'), function () { permDialog([e]); }]);
      if (!e.k) { items.push([T('fm_delete'), function () { removeItems([e]); }, 'danger']); }
    }
    menuEl = el('div', 'fm-menu');
    items.forEach(function (it) {
      var b = el('button', it[2] || '', it[0]); b.type = 'button';
      b.onclick = function (ev) { ev.stopPropagation(); closeMenu(); it[1](); };
      menuEl.appendChild(b);
    });
    document.body.appendChild(menuEl);
    var rc = anchor.getBoundingClientRect();
    var top = rc.bottom + window.scrollY + 4;
    var left = Math.max(8, rc.right + window.scrollX - menuEl.offsetWidth);
    if (rc.bottom + menuEl.offsetHeight + 8 > window.innerHeight) { top = Math.max(window.scrollY + 8, rc.top + window.scrollY - menuEl.offsetHeight - 4); }
    menuEl.style.top = top + 'px'; menuEl.style.left = left + 'px';
  }

  /* ---------- selection & clipboard ------------------------------------- */
  function selList() { return Object.keys(S.sel).map(function (k) { return S.sel[k]; }); }
  function renderSel() {
    var n = selList().length, all = $('fm-all'), shown = sorted();
    var on = shown.filter(function (e) { return S.sel[e.n]; }).length;
    all.checked = on > 0 && on === shown.length; all.indeterminate = on > 0 && on < shown.length;
    $('fm-selbar').hidden = !n;
    $('fm-selcount').textContent = T('fm_selected', n);
    var ro = S.data && S.data.ro;
    var anyProt = selList().some(function (e) { return e.k; });
    document.querySelectorAll('[data-bulk]').forEach(function (b) {
      var k = b.getAttribute('data-bulk');
      b.disabled = (ro && k !== 'copy' && k !== 'none') || (anyProt && (k === 'cut' || k === 'rm'));
    });
  }
  function setClip(op, items) {
    S.clip = { op: op, from: S.path, items: items.map(function (e) { return { n: e.n, t: e.t, own: ours(realOf(e)) }; }) };
    renderClip();
  }
  function renderClip() {
    var c = S.clip;
    $('fm-clip').hidden = !c;
    if (c) {
      $('fm-cliptext').textContent = T(c.op === 'cp' ? 'fm_clip_copy' : 'fm_clip_cut', c.items.length) + ' — ' + c.from;
    }
  }

  // Run STEP(item) -> server answer on each item in turn; every failure is
  // named. Resolves with the items that failed.
  function each(items, step) {
    var failed = [], msgs = [];
    return items.reduce(function (chain, it) {
      return chain.then(function () { return step(it); }).then(function (d) {
        if (d && !d.ok) { failed.push(it); msgs.push(errText(d, it.n)); }
      });
    }, Promise.resolve()).then(function () {
      if (!failed.length) { toast(T('fm_done'), 'ok'); }
      else { toast(msgs.slice(0, 3).join('\n') + (msgs.length > 3 ? '\n+' + (msgs.length - 3) : ''), 'bad', 7000); }
      return failed;
    });
  }

  function paste() {
    var c = S.clip, dir = S.path; if (!c) { return; }
    var names = {};
    (S.data.entries || []).forEach(function (e) { names[e.n] = 1; });
    var ask = c.op === 'mv' && c.from !== dir && c.items.some(function (i) { return i.own; }) ?
      confirmDlg(T('fm_ours_mv'), T('fm_paste'), true) : Promise.resolve(true);
    ask.then(function (yes) {
      if (!yes) { return; }
      return window.OpenCCA.busy(each(c.items, function (it) {
        var name = it.n;
        if (c.from === dir) {
          if (c.op === 'mv') { return null; }
          var i = 1, stem = name.replace(/(\.[^.]*)?$/, ''), ext = (/\.[^.]*$/.exec(name) || [''])[0];
          while (names[name]) { name = stem + (i === 1 ? ' copy' : ' copy ' + i) + ext; i++; }
        } else if (names[name]) { return { ok: false, code: 'exists' }; }
        names[name] = 1;
        return post({ action: c.op, path: join(c.from, it.n), dir: dir, name: name });
      })).then(function (failed) {
        if (c.op === 'mv' && S.clip === c) {   // keep only what is still to move
          if (failed.length) { c.items = failed; } else { S.clip = null; }
        }
        renderClip(); reload();
      });
    });
  }

  /* ---------- actions ---------------------------------------------------- */
  function renameItem(e) {
    var dir = S.path;
    (ours(realOf(e)) ? confirmDlg(T('fm_ours_mv'), T('fm_rename'), true) : Promise.resolve(true)).then(function (yes) {
      if (!yes) { return; }
      return nameDlg(T('fm_rename'), T('fm_new_name'), e.n, T('fm_rename'), function (n) {
        return post({ action: 'mv', path: join(dir, e.n), dir: dir, name: n });
      }).then(function (n) { if (n) { delete S.sel[e.n]; reload(); } });
    });
  }

  function removeItems(items) {
    var dir = S.path, box = el('div');
    var own = items.filter(function (e) { return ours(realOf(e)); });
    box.appendChild(el('p', 'fm-dlg-text', items.length === 1 ? T('fm_confirm_rm', join(dir, items[0].n)) : T('fm_confirm_rm_n', items.length)));
    if (own.length) {
      box.appendChild(el('p', 'fm-dlg-warn', T('fm_ours_rm', own.slice(0, 4).map(function (e) { return e.n; }).join(', ') + (own.length > 4 ? '…' : ''))));
    }
    confirmDlg(box, T('fm_delete'), true).then(function (ok) {
      if (!ok) { return; }
      window.OpenCCA.busy(each(items, function (e) {
        return post({ action: 'rm', path: join(dir, e.n) }).then(function (d) {
          if (d.ok && S.path === dir) { delete S.sel[e.n]; }
          return d;
        });
      })).then(reload);
    });
  }

  function mkdir() {
    var dir = S.path;
    nameDlg(T('fm_mkdir'), T('fm_folder_name'), '', T('fm_create'), function (n) {
      return post({ action: 'mkdir', path: join(dir, n) });
    }).then(function (n) { if (n) { reload(); } });
  }

  function newFile() {
    var dir = S.path;
    nameDlg(T('fm_newfile'), T('fm_file_name'), '', T('fm_create'), function (n) {
      return post({ action: 'upload', path: join(dir, n) });
    }).then(function (n) {
      if (n) { reload(); editFile(join(dir, n), { n: n, s: 0 }); }
    });
  }

  /* Write CONTENT to P; asks before overwriting and before touching a
     checksummed Tigo file. Resolves with the server answer, or null when the
     user said no. */
  function writeFile(p, content, overwrite, onProgress) {
    var params = { action: 'upload', path: p, overwrite: overwrite ? 1 : undefined };
    return upload(params, content, onProgress).then(function again(d) {
      var ask;
      if (d.code === 'exists' && !params.overwrite) {
        ask = confirmDlg(T('fm_overwrite', base(p)), T('fm_replace'));
      } else if (d.code === 'csumwrite' && !params.csum) {
        ask = confirmDlg(T('fm_csum_warn', p), T('fm_save'), true);
      } else { return d; }
      return ask.then(function (ok) {
        if (!ok) { return null; }
        params.overwrite = 1; if (d.code === 'csumwrite') { params.csum = 1; }
        return upload(params, content, onProgress).then(again);
      });
    });
  }

  /* ---------- editor ----------------------------------------------------- */
  // A text box holds Unicode with \n line ends only. Keep what the file really
  // used (encoding, BOM, line ends) and write it back the same way.
  function decode(bytes) {
    var f = { enc: 'UTF-8', bom: false, eol: '\n', mixed: false }, i, s = '';
    try { s = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
    catch (e) {
      f.enc = 'ISO-8859-1'; s = '';
      for (i = 0; i < bytes.length; i += 4096) { s += String.fromCharCode.apply(null, bytes.subarray(i, i + 4096)); }
    }
    if (s.charCodeAt(0) === 0xFEFF) { f.bom = true; s = s.slice(1); }
    var crlf = (s.match(/\r\n/g) || []).length;
    var lf = (s.match(/\n/g) || []).length - crlf, cr = (s.match(/\r/g) || []).length - crlf;
    if (crlf >= lf && crlf >= cr && crlf) { f.eol = '\r\n'; } else if (cr > lf) { f.eol = '\r'; }
    f.mixed = (crlf ? 1 : 0) + (lf ? 1 : 0) + (cr ? 1 : 0) > 1;
    f.text = s.replace(/\r\n?/g, '\n');
    return f;
  }
  function encode(f, text) {
    var s = (f.bom ? '\uFEFF' : '') + (f.eol === '\n' ? text : text.replace(/\n/g, f.eol)), i, out, bad;
    if (f.enc === 'UTF-8') { return new Blob([s]); }
    bad = /[^\x00-\xff]/.exec(s);
    if (bad) { throw new Error(T('fm_e_charset', bad[0], f.enc)); }
    out = new Uint8Array(s.length);
    for (i = 0; i < s.length; i++) { out[i] = s.charCodeAt(i); }
    return new Blob([out]);
  }
  var EOL_NAME = { '\n': 'LF', '\r\n': 'CRLF', '\r': 'CR' };

  function editFile(p, e) {
    if (e.s > EDIT_MAX) { toast(errText({ code: 'toobig' }), 'bad'); return; }
    window.OpenCCA.busy(fetch(API + '?' + qs({ view: 'read', path: p }), { cache: 'no-store', credentials: 'same-origin' })
      .catch(function () { throw new Error(errText(netErr())); })
      .then(function (r) {
        var ct = r.headers.get('Content-Type') || '';
        if (ct.indexOf('application/json') === 0) { return r.json().then(function (d) { throw new Error(errText(d)); }); }
        if (!r.ok) { throw new Error(errText({ message: 'HTTP ' + r.status })); }
        return r.arrayBuffer();
      }))
      .then(function (buf) {
        var bytes = new Uint8Array(buf);
        if (bytes.indexOf(0) >= 0) {
          return confirmDlg(T('fm_binary', e.n), T('fm_download')).then(function (ok) { if (ok) { download(p); } });
        }
        editor(p, decode(bytes), bytes.length);
      })
      .catch(function (err) { toast(err.message, 'bad', 6000); });
  }

  function editor(p, f, size) {
    var ro = !!(S.data && S.data.ro);
    var ta = el('textarea', 'fm-editor'); ta.value = f.text; ta.spellcheck = false;
    ta.autocapitalize = 'off'; ta.setAttribute('autocorrect', 'off'); ta.setAttribute('aria-label', p);
    ta.readOnly = ro;
    var start = ta.value;
    var st = el('div', 'fm-edstat'), mod = el('b', '', T('fm_modified'));
    st.appendChild(el('span', '', f.enc + (f.bom ? ' BOM' : '') + ' · ' + EOL_NAME[f.eol] + ' · ' + fmtSize(size)));
    if (f.mixed) { st.appendChild(el('span', 'fm-edwarn', T('fm_mixed', EOL_NAME[f.eol]))); }
    if (ro) { st.appendChild(el('span', '', T('fm_ro'))); }
    st.appendChild(mod);
    function dirty() { return !ro && ta.value !== start; }
    function mark() { mod.hidden = !dirty(); }
    function leaving(ev) { if (dirty()) { ev.preventDefault(); ev.returnValue = ''; } }
    mark();
    ta.addEventListener('input', mark);
    ta.addEventListener('keydown', function (ev) {
      if (ev.key === 'Tab' && !ev.shiftKey && !ro) {
        ev.preventDefault();
        ta.setRangeText('\t', ta.selectionStart, ta.selectionEnd, 'end'); mark();
      }
    });
    var wrap = el('div');
    wrap.appendChild(el('div', 'fm-meta fm-edpath', p));
    wrap.appendChild(ta); wrap.appendChild(st);
    window.addEventListener('beforeunload', leaving);
    var saved = null;
    pushDialogEntry();
    dialog(base(p), wrap, T('fm_save'), {
      wide: true, noOk: ro, saveKey: true,
      onOk: function () {
        if (!dirty()) { return Promise.resolve(true); }
        var blob;
        try { blob = encode(f, ta.value); } catch (err) { return Promise.reject(err); }
        return writeFile(p, blob, true).then(function (d) {
          if (!d) { return false; }
          if (!d.ok && d.code !== 'csumfail') { throw new Error(errText(d) + ' ' + T('fm_kept')); }
          saved = d; return true;
        });
      },
      canCancel: function () {
        return dirty() ? confirmDlg(T('fm_discard_q', base(p)), T('fm_discard'), true) : Promise.resolve(true);
      }
    }).then(function () {
      window.removeEventListener('beforeunload', leaving);
      return dropDialogEntry();
    }).then(function () {
      if (!saved) { return; }
      if (saved.ok) { toast(saved.csum ? T('fm_saved_csum') : T('fm_saved'), 'ok'); }
      else { toast(errText(saved), 'bad', 15000); }
      reload();
    });
  }

  /* ---------- upload ----------------------------------------------------- */
  var uploading = false;
  function uploadFiles(files) {
    if (!files || !files.length || S.data.ro) { return; }
    if (uploading) { toast(T('fm_up_busy'), 'info'); return; }
    uploading = true;
    // The destination is the folder open now, even if the user moves on meanwhile.
    var dir = S.path, list = Array.prototype.slice.call(files), i = 0, okN = 0, msgs = [];
    var bar = $('fm-bar'), pr = $('fm-progress'), txt = $('fm-progtext');
    function leaving(ev) { ev.preventDefault(); ev.returnValue = ''; }
    window.addEventListener('beforeunload', leaving);
    pr.hidden = false;
    function next() {
      if (i >= list.length) {
        pr.hidden = true; uploading = false;
        window.removeEventListener('beforeunload', leaving);
        if (msgs.length) { toast(msgs.slice(0, 3).join('\n') + (msgs.length > 3 ? '\n+' + (msgs.length - 3) : ''), 'bad', 8000); }
        else if (okN) { toast(T('fm_uploaded', okN === 1 ? list[0].name : okN), 'ok'); }
        if (S.path === dir) { reload(); }
        return;
      }
      var f = list[i++];
      if (!validName(f.name)) { msgs.push(errText({ code: 'badname' }, f.name)); next(); return; }
      txt.textContent = T('fm_uploading', f.name, i, list.length) + ' → ' + dir;
      bar.style.width = '0%';
      writeFile(join(dir, f.name), f, false, function (fr) { bar.style.width = Math.round(fr * 100) + '%'; })
        .then(function (d) {
          if (d && d.ok) { okN++; } else if (d) { msgs.push(errText(d, f.name)); }
          next();
        });
    }
    next();
  }

  /* ---------- permissions ------------------------------------------------ */
  function permDialog(items) {
    var first = items[0], dir = S.path;
    var mode = parseInt(first.m, 8) || 0;
    var box = el('div', 'fm-perm-dlg');
    if (items.length === 1) { box.appendChild(el('div', 'fm-meta', join(dir, first.n) + ' — ' + T('fm_mode_cur', first.p + ' ' + first.m))); }
    else { box.appendChild(el('div', 'fm-meta', T('fm_selected', items.length))); }

    var grid = el('div', 'fm-pgrid');
    grid.appendChild(el('span'));
    ['fm_r', 'fm_w', 'fm_x'].forEach(function (k) { grid.appendChild(el('span', 'fm-ph', T(k))); });
    var cbs = [];
    [['fm_user', 6], ['fm_group', 3], ['fm_other', 0]].forEach(function (w) {
      grid.appendChild(el('span', 'fm-ph', T(w[0])));
      [4, 2, 1].forEach(function (bit) {
        var c = el('input'); c.type = 'checkbox'; c.dataset.bit = bit << w[1];
        c.checked = !!(mode & (bit << w[1]));
        cbs.push(c); grid.appendChild(c);
      });
    });
    grid.appendChild(el('span', 'fm-ph', T('fm_special')));
    [['fm_setuid', 2048], ['fm_setgid', 1024], ['fm_sticky', 512]].forEach(function (s) {
      var l = el('label', 'fm-spec');
      var c = el('input'); c.type = 'checkbox'; c.dataset.bit = s[1]; c.checked = !!(mode & s[1]);
      cbs.push(c); l.appendChild(c); l.appendChild(document.createTextNode(' ' + T(s[0])));
      grid.appendChild(l);
    });
    box.appendChild(grid);

    var oct = el('input'); oct.type = 'text'; oct.inputMode = 'numeric'; oct.maxLength = 4;
    var ol = el('label', 'field'); ol.appendChild(el('span', '', T('fm_octal'))); ol.appendChild(oct);
    box.appendChild(ol);
    function fromBits() {
      var v = 0; cbs.forEach(function (c) { if (c.checked) { v |= +c.dataset.bit; } });
      oct.value = v.toString(8).padStart(3, '0');
    }
    function fromOct() {
      if (!/^[0-7]{3,4}$/.test(oct.value)) { return; }
      var v = parseInt(oct.value, 8);
      cbs.forEach(function (c) { c.checked = !!(v & +c.dataset.bit); });
    }
    cbs.forEach(function (c) { c.onchange = fromBits; });
    oct.oninput = fromOct;
    fromBits();

    var own = el('input'); own.type = 'text'; own.spellcheck = false;
    own.value = items.length === 1 ? first.u + ':' + first.g : '';
    var owl = el('label', 'field'); owl.appendChild(el('span', '', T('fm_owner'))); owl.appendChild(own);
    box.appendChild(owl);

    var anyDir = items.some(function (e) { return e.t === 'd'; });
    var rec = el('input'); rec.type = 'checkbox';
    if (anyDir) {
      var rl = el('label', 'fm-spec'); rl.appendChild(rec); rl.appendChild(document.createTextNode(' ' + T('fm_recursive')));
      box.appendChild(rl);
    }

    var m = first.m;
    dialog(T('fm_perms'), box, T('fm_apply'), { onOk: function () {
      m = oct.value.replace(/^0(?=[0-7]{3}$)/, '');
      return /^[0-7]{3,4}$/.test(m) ? Promise.resolve(true) : Promise.reject(new Error(errText({ code: 'badmode' })));
    } }).then(function (ok) {
      if (!ok) { return; }
      var origOwn = items.length === 1 ? first.u + ':' + first.g : '', o = own.value.trim();
      window.OpenCCA.busy(each(items, function (e) {
        var p = join(dir, e.n), r = rec.checked && e.t === 'd' ? 1 : undefined, last = null;
        // chown first: it clears the setuid and setgid bits
        return (o && (o !== origOwn || r) ? post({ action: 'chown', path: p, owner: o, rec: r }) : Promise.resolve(null)).then(function (d) {
          last = d;
          if (d && !d.ok) { return d; }
          return m !== e.m || r || d ? post({ action: 'chmod', path: p, mode: m, rec: r }) : last;
        });
      })).then(reload);
    });
  }

  /* ---------- wiring ----------------------------------------------------- */
  function init() {
    [['fm-up', 'up'], ['fm-refresh', 'reload'], ['fm-pathedit', 'pen'], ['fm-upload-btn', 'upload'], ['fm-mkdir', 'mkdir'], ['fm-newfile', 'newfile']].forEach(function (b) {
      $(b[0]).insertBefore(icon(SVG[b[1]] ? b[1] : 'file'), $(b[0]).firstChild);
    });
    $('fm-pathform').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var v = $('fm-path').value.trim() || '/';
      if (v.charAt(0) !== '/') { v = join(S.path, v); }
      go(v.replace(/\/+$/, '') || '/');
    });
    $('fm-path').onkeydown = function (ev) { if (ev.key === 'Escape') { closePathEdit(); } };
    $('fm-pathedit').onclick = openPathEdit;
    $('fm-pathcancel').onclick = closePathEdit;
    $('fm-up').onclick = function () { go(parent(S.path)); };
    $('fm-refresh').onclick = reload;
    $('fm-mkdir').onclick = mkdir;
    $('fm-newfile').onclick = newFile;
    $('fm-upload-btn').onclick = function () { $('fm-upload').click(); };
    $('fm-upload').onchange = function () { uploadFiles(this.files); this.value = ''; };
    $('fm-filter').oninput = function () { S.filter = this.value; render(); };
    $('fm-all').onchange = function () {
      var on = this.checked;
      sorted().forEach(function (e) { if (on) { S.sel[e.n] = e; } else { delete S.sel[e.n]; } });
      render();
    };
    document.querySelectorAll('#fm-head [data-sort]').forEach(function (h) {
      h.onclick = function () { sortBy(h.getAttribute('data-sort')); };
    });
    $('fm-paste').onclick = paste;
    $('fm-clipclear').onclick = function () { S.clip = null; renderClip(); };
    document.querySelectorAll('[data-bulk]').forEach(function (b) {
      b.onclick = function () {
        var k = b.getAttribute('data-bulk'), items = selList();
        if (k === 'none') { S.sel = {}; render(); return; }
        if (!items.length) { return; }
        if (k === 'copy') { setClip('cp', items); }
        else if (k === 'cut') { setClip('mv', items); }
        else if (k === 'chmod') { permDialog(items); }
        else if (k === 'rm') { removeItems(items); }
      };
    });

    var q = $('fm-quick');
    QUICK.forEach(function (p) {
      var b = el('button', 'chip chip-grp', p); b.type = 'button'; b.setAttribute('data-path', p);
      b.onclick = function () { go(p); };
      q.appendChild(b);
    });

    // drag & drop upload
    var card = document.querySelector('.fm-card'), depth = 0;
    card.addEventListener('dragenter', function (ev) { ev.preventDefault(); depth++; card.classList.add('dragging'); });
    card.addEventListener('dragleave', function () { if (--depth <= 0) { depth = 0; card.classList.remove('dragging'); } });
    card.addEventListener('dragover', function (ev) { ev.preventDefault(); });
    card.addEventListener('drop', function (ev) {
      ev.preventDefault(); depth = 0; card.classList.remove('dragging');
      if (ev.dataTransfer && ev.dataTransfer.files.length && S.data) { uploadFiles(ev.dataTransfer.files); }
    });

    window.addEventListener('popstate', onPop);
    window.OC_onLangChange = function () {
      if (!$('fm-locked').hidden) { locked(); }
      if (S.data) { render(); }
    };
    load(S.path);
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); } else { init(); }
})();
