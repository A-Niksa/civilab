# CiviLab · سیویلب

A Persian, right-to-left course portal for the Geotechnical Laboratory, Department of Civil Engineering, Sharif University of Technology.

- Sharif-only login with student numbers and staff usernames.
- Professors and site administrators can create student accounts, publish PDF resources, and assign homework. Site administrators can also provision teaching assistants.
- Students submit one file per homework and can replace it before the deadline. TAs, professors, and administrators can download individual submissions or a ZIP archive. Each assignment appears on a built-in Solar Hijri calendar with deadlines in Tehran time.
- TAI answers civil engineering questions in Persian and English and cites the indexed course materials when they support an answer. Interactive labs have a coming-soon tile.

## Run locally

Requires Python 3.11 or later and PostgreSQL. Install `requirements.txt` into a virtual environment and set `CIVILAB_DB` to a PostgreSQL connection string for an empty database owned by the app role. The default is `dbname=civilab`. Give each bootstrap account a unique initial password of at least 12 characters. Put the file outside the repository and restrict access to it.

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

Open [127.0.0.1:8000](http://127.0.0.1:8000/). Staff can add students with their Sharif student numbers. Users go straight to the panel after sign-in and can change their password in account settings. The portal uses one shared Sharif course space.

## Production

The `deploy/` directory contains the Caddy and systemd configuration for Ubuntu, with Gunicorn listening on loopback. Install Caddy and Gunicorn, create the unprivileged `civilab` service account, and install the app under `/opt/civilab`. Install PostgreSQL and the `python3-psycopg` package. Create a non-superuser database role and database named `civilab`; the service uses local peer authentication as the `civilab` OS user. On a dedicated PostgreSQL instance, include `deploy/civilab-postgresql.conf` in the cluster configuration to use Unix sockets only. The service initializes the schema. To create the initial staff accounts, run the bootstrap command as the service user with the production `CIVILAB_DB` connection string, using a temporarily readable private file and removing that copy after bootstrap. Bootstrapping leaves existing accounts in place. Point the public DNS records for `civilab.ir` and `panel.civilab.ir` at the deployment. Allow ports 80 and 443 for Caddy to obtain the certificates. The root domain hosts the landing page and the panel subdomain serves login and authenticated routes. Back up production with `pg_dump`. For an older SQLite installation, take a consistent snapshot while writes are stopped and run `python3 migrate_sqlite.py /path/to/snapshot.sqlite3` as the service user against an empty PostgreSQL target. The migration copies durable tables in one transaction, verifies row counts, and advances the identity sequences.

## Assets

CiviLab's wordmarks and the 3D geotechnical illustrations come from the supplied CiviLab brand assets and website concept. The Sharif emblem is from [Worldvectorlogo](https://worldvectorlogo.com/logo/sharif). Vazirmatn is distributed under the [SIL Open Font License](static/OFL.txt). [KaTeX 0.19.1](https://github.com/KaTeX/KaTeX/releases/tag/v0.19.1) is distributed under the [MIT license](static/katex-LICENSE.txt).

## TAI course assistant

Set `CIVILAB_DEEPSEEK_KEY` and `CIVILAB_TAI_MODEL` in the protected service environment file `/etc/civilab/tai.env` before restarting the app. Keep the environment file root-readable only. Set `CIVILAB_TAI_INPUT_RATE`, `CIVILAB_TAI_CACHE_RATE`, and `CIVILAB_TAI_OUTPUT_RATE` to the selected model’s highest prices in nanodollars per token. The optional `CIVILAB_TAI_BUDGET_NANO` is the shared total spend ceiling in integer nanodollars, with a default of 2 USD. Install Ubuntu's `poppler-utils` package for text PDF indexing.

Professors and administrators can index DOCX, text PDF, and UTF-8 TXT documents through **منابع TAI**. Text is extracted and split into passages. A private PostgreSQL index stores normalized sparse vectors with Persian/English geotechnical concept dimensions. Uploaded source binaries are discarded after extraction. Source text shown to students is limited to short, verified quotes attached to their answers. Rule checks and a restricted generation prompt limit use to civil engineering and closely related subjects. Course citations are verified against retrieved passages. When useful excerpts are unavailable, TAI can answer from general engineering knowledge and labels those replies separately. The generator has no tools or web access. It can explain engineering standards with version caveats, render TeX equations as native MathML using the locally hosted KaTeX library, and display short code examples for explicitly requested civil engineering calculations. Code examples are validated and are never executed by the site. The original course materials and demo credentials are provisioned outside Git.

To seed a course source on a new installation, run as the service user with the production database configured:

```sh
python3 app.py seed-tai /path/readable-by-service/source.docx 'عنوان منبع'
```

TAI sends the question and at most four short excerpts to the configured DeepSeek endpoint. The timing indicator shows when a response is being prepared. The app records the charged token categories, an estimate at the published peak price, and one optional like/dislike per reply. See **مصرف و بازخوردهای TAI** in the administrator's TAI screen. The default student limit is 0.50 USD per Tehran calendar day. The default teaching staff and administrator limit is 2.00 USD per account for the full period. The shared cap applies to all accounts. Concurrent requests reserve budget before calling the provider, and uncertain failures are accounted for at their reserved amount.

### Production rate limiting

On the dedicated Ubuntu host install `redis-server` and `python3-redis`. Include
`deploy/civilab-redis.conf` at the end of the Redis server configuration and add
the `civilab` service user to the `redis` group. Restart Redis before restarting
CiviLab. Production uses a private Unix socket with no TCP listener. Redis
applies atomic time-window limits to sign-in, questions, votes, and indexing.
If the configured Redis service is unavailable, those routes return a temporary
error. Local installs without `CIVILAB_REDIS_SOCKET` use the PostgreSQL rate limiter.
Spend budgets are stored durably in PostgreSQL regardless of the rate limiter.
