"""Crée uniquement ukit et son rôle manquant via PostgreSQL local, sans reset."""
import json
import subprocess
import sys


def identifier(value):
    return '"' + value.replace('"', '""') + '"'


def literal(value):
    return "'" + value.replace("'", "''") + "'"


def provision(config, execute):
    if config.get('database') != 'ukit' or config.get('host') not in ('localhost', '127.0.0.1', '::1'):
        raise ValueError('Seule la base locale ukit peut etre preparee.')
    role = config.get('user', '')
    password = config.get('password', '')
    port = int(config['port'])
    if not role or not password or not 1 <= port <= 65535 or '\x00' in role + password:
        raise ValueError('Configuration TARGET_DB invalide.')
    execute('postgres', port, "SET standard_conforming_strings=on; SET log_statement='none'; SET log_min_error_statement='panic';")
    exists = execute('postgres', port, 'SELECT 1 FROM pg_roles WHERE rolname=' + literal(role)).strip()
    if exists != '1':
        execute('postgres', port, "SET standard_conforming_strings=on; SET log_statement='none'; SET log_min_error_statement='panic'; SET password_encryption='scram-sha-256'; CREATE ROLE " + identifier(role) + ' LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD ' + literal(password))
    exists = execute('postgres', port, "SELECT 1 FROM pg_database WHERE datname='ukit'").strip()
    if exists != '1':
        execute('postgres', port, 'CREATE DATABASE "ukit" OWNER ' + identifier(role))


def execute(database, port, sql):
    result = subprocess.run(['runuser', '-u', 'postgres', '--', 'psql', '-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-h', '/var/run/postgresql', '-p', str(port), '-d', database], input=sql, text=True, capture_output=True, check=False)
    if result.returncode:
        raise RuntimeError('Provisionnement local refuse : verifier le service PostgreSQL, son port et le compte systeme postgres. Aucun secret affiche.')
    return result.stdout


if __name__ == '__main__':
    try:
        provision(json.load(sys.stdin), execute)
        print('Base ukit et role local prepares ; base et role existants conserves.')
    except Exception as error:
        print(str(error) if isinstance(error, (ValueError, RuntimeError)) else 'Configuration locale ou connexion PostgreSQL invalide.', file=sys.stderr)
        sys.exit(1)
