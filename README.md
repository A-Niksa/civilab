# CiviLab · سیوی‌لب

A Persian, right-to-left course portal for the Geotechnical Laboratory, Department of Civil Engineering, Sharif University of Technology.

- Sharif-only login with student numbers and staff usernames.
- Professors and site administrators can create student accounts, publish PDF resources, and assign homework. Site administrators can also provision teaching assistants.
- Students submit one file per homework and can replace it before the deadline. TAs, professors, and administrators can download individual submissions or a ZIP archive. Each assignment appears on a built-in Solar Hijri calendar with deadlines in Tehran time.
- The interactive labs and TAI (دستیار هوش مصنوعی) have preview screens. The DeepSeek/RAG integration is deferred.

## Run locally

Requires Python 3.11 or later. Give each bootstrap account a unique temporary password of at least 12 characters. Put the file outside the repository and restrict access to it.

```json
[
  {"username":"local-admin","name":"مدیر سامانه","role":"site_admin","password":"<unique temporary password>"},
  {"username":"local-professor","name":"استاد درس","role":"professor","password":"<different temporary password>"}
]
```

```sh
python3 app.py bootstrap /path/to/private-bootstrap.json
python3 app.py serve
```

Open [127.0.0.1:8000](http://127.0.0.1:8000/). Staff can add students with their Sharif student numbers. Temporary passwords must be changed on first login. The portal uses one shared Sharif course space.

## Production

The `deploy/` directory contains the Caddy and systemd configuration for Ubuntu, with Gunicorn listening on loopback. Install Caddy and Gunicorn, create the unprivileged `civilab` service account, and install the app under `/opt/civilab`. The service initializes SQLite under `/var/lib/civilab`. To create the initial staff accounts, run the bootstrap command as the service user with `CIVILAB_DB=/var/lib/civilab/civilab.sqlite3`, using a temporarily readable private file and removing that copy after bootstrap. Bootstrapping leaves existing accounts in place. Configure public DNS and allow ports 80 and 443 for Caddy to obtain a certificate. Back up the SQLite database using SQLite's backup API or an equivalent consistent snapshot.

## Assets

CiviLab's wordmarks and the 3D geotechnical illustrations come from the supplied CiviLab brand assets and website concept. The Sharif emblem is from [Worldvectorlogo](https://worldvectorlogo.com/logo/sharif). Vazirmatn is distributed under the [SIL Open Font License](static/OFL.txt).
