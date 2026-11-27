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


def failure_hint(stderr, port):
    text = stderr.lower()
    if 'no such file or directory' in text:
        return f'Socket PostgreSQL absent pour le port {port}. Verifier pg_lsclusters et unix_socket_directories.'
    if 'connection refused' in text:
        return f'PostgreSQL refuse la connexion sur le port {port}. Verifier le cluster et ses journaux.'
    if 'peer authentication failed' in text:
        return 'Authentification locale peer refusee pour postgres. Verifier les regles local de pg_hba.conf.'
    if 'password authentication failed' in text or 'no password supplied' in text:
        return 'Le compte systeme postgres ne peut pas ouvrir la session locale sans mot de passe. Verifier pg_hba.conf ; ne pas activer trust.'
    if 'permission denied' in text or 'must be superuser' in text:
        return 'Droits insuffisants pour le compte PostgreSQL de provisionnement postgres.'
    if 'database "postgres" does not exist' in text:
        return 'La base de maintenance postgres est absente du cluster configure.'
    if 'role "postgres" does not exist' in text:
        return 'Le role PostgreSQL postgres est absent du cluster configure.'
    return f'Echec SQL de provisionnement sur le port {port}. Consulter les journaux PostgreSQL localement. Aucun SQL ni secret affiche.'


def execute(database, port, sql):
    result = subprocess.run(['runuser', '-u', 'postgres', '--', 'env', 'LC_ALL=C', 'PGCONNECT_TIMEOUT=10', 'psql', '-X', '-w', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-h', '/var/run/postgresql', '-p', str(port), '-d', database], input=sql, text=True, capture_output=True, check=False, cwd='/tmp')
    if result.returncode:
        raise RuntimeError(failure_hint(result.stderr, port))
    return result.stdout


if __name__ == '__main__':
    try:
        provision(json.load(sys.stdin), execute)
        print('Base ukit et role local prepares ; base et role existants conserves.')
    except Exception as error:
        print(str(error) if isinstance(error, (ValueError, RuntimeError)) else 'Configuration locale ou connexion PostgreSQL invalide.', file=sys.stderr)
        sys.exit(1)
