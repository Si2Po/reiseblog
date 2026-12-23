-- Neues ANMELDE-Passwort für ein Konto setzen (Notfall, wenn es vergessen wurde).
-- Die App verschickt keine E-Mails, deshalb geht „Passwort vergessen“ nur über diesen Weg.
--
-- Wichtig: Das ist nur das Passwort zum Anmelden. Das Tagebuch-Passwort (Verschlüsselung) lässt sich
-- so NICHT zurücksetzen – dafür gibt es den Notfall-Code. Die Reisen bleiben unverändert.
--
-- So geht's:
-- 1. Unten E-MAIL und NEUES-PASSWORT ersetzen (Passwort mindestens 6 Zeichen; die Anführungszeichen bleiben stehen).
-- 2. Supabase → SQL Editor → New query → alles einfügen → Run.
-- 3. Erwartet: „Success. 1 row affected“ (bei 0: E-Mail falsch geschrieben).
-- 4. Mit dem neuen Passwort anmelden und es in der App unter Einstellungen → Konto → „Anmelde-Passwort ändern“ neu setzen.
-- Diese Datei NICHT mit eingetragenem Passwort speichern oder hochladen, nur im SQL-Editor ausfüllen.

update auth.users
   set encrypted_password = extensions.crypt('NEUES-PASSWORT', extensions.gen_salt('bf')),
       email_confirmed_at = coalesce(email_confirmed_at, now()),
       updated_at = now()
 where email = lower(trim('E-MAIL'));
