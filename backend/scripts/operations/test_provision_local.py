import unittest
from provision_local import provision, failure_hint


class ProvisionTests(unittest.TestCase):
    def test_diagnostics_do_not_expose_raw_sql_or_secrets(self):
        for message in ['connection refused SECRET', 'No such file or directory SECRET', 'Peer authentication failed SECRET', 'no password supplied SECRET', 'permission denied SECRET', 'invalid SQL PASSWORD SECRET']:
            self.assertNotIn('SECRET', failure_hint(message,5432))
        self.assertIn('Socket',failure_hint('No such file or directory',5432))
        self.assertIn('pg_hba.conf',failure_hint('Peer authentication failed',5432))
    config = dict(host='127.0.0.1', port=5432, database='ukit', user='ustock', password="a'password")

    def test_existing_database_and_role_are_untouched(self):
        calls = []
        def execute(database, port, sql):
            calls.append(sql)
            return '1' if sql.startswith('SELECT') else ''
        provision(self.config, execute)
        self.assertFalse(any('CREATE ' in sql or 'ALTER ' in sql or 'DROP ' in sql for sql in calls))

    def test_missing_database_and_role_are_created(self):
        calls = []
        def execute(database, port, sql):
            calls.append(sql)
            return ''
        provision(self.config, execute)
        self.assertTrue(any('CREATE ROLE "ustock" LOGIN NOSUPERUSER NOCREATEDB' in sql for sql in calls))
        self.assertIn('CREATE DATABASE "ukit" OWNER "ustock"', calls)
        self.assertTrue(any("a''password" in sql for sql in calls))

    def test_remote_or_upya_target_is_refused_before_query(self):
        for patch in [dict(host='remote'), dict(database='UPYADataDB')]:
            with self.assertRaises(ValueError):
                provision({**self.config, **patch}, lambda *args: self.fail('Unexpected SQL'))


if __name__ == '__main__':
    unittest.main()
