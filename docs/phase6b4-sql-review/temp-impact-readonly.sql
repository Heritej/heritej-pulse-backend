-- Read-only database ACL inventory. Run against a positively verified target.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY;

SELECT transaction_timestamp() AS snapshot_at,
       current_database() AS database_name,
       current_setting('server_version_num') AS server_version_num,
       current_setting('transaction_read_only') AS transaction_read_only,
       pg_get_userbyid(d.datdba) AS database_owner,
       d.datacl::text AS recorded_acl,
       pg_size_bytes(current_setting('block_size')) AS block_bytes,
       pg_database_size(d.oid) AS database_bytes
FROM pg_database d WHERE d.datname = current_database();

SELECT CASE a.grantee WHEN 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
       pg_get_userbyid(a.grantor) AS grantor, a.privilege_type, a.is_grantable
FROM pg_database d
CROSS JOIN LATERAL aclexplode(coalesce(d.datacl, acldefault('d',d.datdba))) a
WHERE d.datname = current_database()
ORDER BY 1,2,3;

SELECT r.rolname AS member, g.rolname AS granted_role, pg_get_userbyid(m.grantor) AS grantor,
       m.admin_option, m.inherit_option, m.set_option
FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member
JOIN pg_roles g ON g.oid=m.roleid
ORDER BY 1,2,3;

-- Model removal of only the pseudo-role PUBLIC's TEMP ACL entry, with no extra grants.
-- Include automatic membership of the database owner in pg_database_owner.
WITH RECURSIVE database AS (
    SELECT * FROM pg_database WHERE datname = current_database()
), acl AS (
    SELECT a.* FROM database d CROSS JOIN LATERAL aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) a
), edges AS (
    SELECT member, roleid FROM pg_auth_members WHERE inherit_option
    UNION
    SELECT d.datdba, r.oid FROM database d, pg_roles r WHERE r.rolname='pg_database_owner'
), inherited(member, roleid) AS (
    SELECT member, roleid FROM edges
    UNION
    SELECT i.member, e.roleid FROM inherited i JOIN edges e ON e.member = i.roleid
)
SELECT r.rolname AS role_name, r.rolcanlogin AS login, r.rolsuper AS superuser,
       r.rolinherit AS role_inherit_default, r.rolbypassrls AS bypass_rls,
       r.rolreplication AS replication, r.rolcreaterole AS create_role, r.rolcreatedb AS create_database,
       has_database_privilege(r.oid,d.oid,'CONNECT') AS connect_now,
       has_database_privilege(r.oid,d.oid,'CREATE') AS create_now,
       has_database_privilege(r.oid,d.oid,'TEMP') AS temp_now,
       EXISTS (SELECT FROM acl WHERE grantee=r.oid AND privilege_type='TEMPORARY') AS temp_direct,
       EXISTS (SELECT FROM acl WHERE grantee=0 AND privilege_type='TEMPORARY') AS temp_via_public,
       ARRAY(
           SELECT DISTINCT pg_get_userbyid(i.roleid)::text FROM inherited i
           JOIN acl a ON a.grantee=i.roleid AND a.privilege_type='TEMPORARY'
           WHERE i.member=r.oid AND i.roleid<>r.oid ORDER BY 1
       ) AS inherited_temp_sources,
       (r.rolsuper OR EXISTS (SELECT FROM acl WHERE grantee=r.oid AND privilege_type='TEMPORARY')
           OR EXISTS (
               SELECT FROM inherited i JOIN acl a ON a.grantee=i.roleid AND a.privilege_type='TEMPORARY'
               WHERE i.member=r.oid
           )) AS temp_after_public_revoke
FROM pg_roles r CROSS JOIN database d
ORDER BY r.rolname;

SELECT n.nspname AS extension_schema,e.extname AS extension_name,e.extversion AS version
FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace
ORDER BY 2;

-- Report owners/counts only. Avoid query text, table names and application names.
SELECT pg_get_userbyid(c.relowner) AS role_name, count(*)::int AS visible_temp_relations
FROM pg_class c WHERE c.relpersistence='t' AND c.relkind IN ('r','p','S')
GROUP BY 1 ORDER BY 1;

SELECT usename AS role_name, backend_type, count(*)::int AS sessions
FROM pg_stat_activity
WHERE datname=current_database() OR (datname IS NULL AND backend_type NOT IN ('client backend','parallel worker'))
GROUP BY 1,2 ORDER BY 1,2;

-- temp_files/temp_bytes count executor spills as well as other internal temp I/O.
-- They are not evidence of a client creating a TEMP table.
SELECT stats_reset,temp_files,temp_bytes FROM pg_stat_database WHERE datname=current_database();

SELECT (to_regclass('cron.job') IS NOT NULL) AS cron_catalog_present,
       (to_regclass('extensions.pg_stat_statements') IS NOT NULL) AS statement_stats_present,
       current_setting('pg_stat_statements.track_utility',true) AS track_utility,
       current_setting('pg_stat_statements.track',true) AS statement_tracking;

ROLLBACK;
