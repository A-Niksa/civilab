"""One-time migration of a closed SQLite snapshot into an empty CiviLab database."""

import argparse
import sqlite3
from contextlib import closing
from pathlib import Path

from psycopg import sql

from app import database, initialize
from tai_chat import migrate_history

TABLES = ('users', 'sessions', 'files', 'homework', 'resources', 'submissions',
          'tai_sources', 'tai_chunks', 'tai_postings', 'tai_limits', 'tai_turns')
OPTIONAL_LEGACY_TABLES = frozenset(table for table in TABLES if table.startswith('tai_'))


def migrate(snapshot):
    initialize()
    with closing(sqlite3.connect(snapshot.resolve().as_uri() + '?mode=ro', uri=True)) as source, database() as target:
        present = {row[0] for row in source.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        missing = set(TABLES) - present - OPTIONAL_LEGACY_TABLES
        if missing:
            raise ValueError(f'Snapshot lacks required tables: {", ".join(sorted(missing))}')
        copied = {}
        for table in TABLES:
            name = sql.Identifier(table)
            target.execute(sql.SQL('LOCK TABLE {} IN ACCESS EXCLUSIVE MODE').format(name))
            count_sql = sql.SQL('SELECT count(*) AS total FROM {}').format(name)
            if target.execute(count_sql).fetchone()['total']:
                raise ValueError(f'Target table {table} is not empty')
            if table not in present:
                continue
            rows = source.execute(f'SELECT * FROM "{table}"')
            columns = [field[0] for field in rows.description]
            column_sql = sql.SQL(', ').join(map(sql.Identifier, columns))
            with target.cursor() as cursor, cursor.copy(
                sql.SQL('COPY {} ({}) FROM STDIN').format(name, column_sql)
            ) as output:
                for row in rows:
                    output.write_row(row)
            before = source.execute(f'SELECT count(*) FROM "{table}"').fetchone()[0]
            after = target.execute(count_sql).fetchone()['total']
            if before != after:
                raise RuntimeError(f'Row count mismatch for {table}')
            if 'id' in columns:
                target.execute(sql.SQL(
                    "SELECT setval(pg_get_serial_sequence(%s, 'id'), coalesce(max(id), 1), count(*) > 0) FROM {}"
                ).format(name), (table,))
            copied[table] = after
        migrate_history(target)
    for table, count in copied.items():
        print(f'{table}: {count}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('snapshot', type=Path)
    migrate(parser.parse_args().snapshot)
