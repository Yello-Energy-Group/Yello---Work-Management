// Keep the exact reviewed function body on clients that paste CRLF text.
// This only transforms the hash-pinned installers. It never executes SQL.
export function dashboardSql(source, expectedBodies) {
  let bodies = 0;
  const sql = source.replace(/(create function [\s\S]*? as )(\$\w*\$)([\s\S]*?)\2;/gi,
    (_, header, tag, body) => {
      bodies++;
      const escaped = body.replaceAll('\\', '\\\\').replaceAll("'", "''").replaceAll('\n', '\\n');
      return header + "E'" + escaped + "';";
    });
  if (bodies !== expectedBodies || source.includes('\r')) throw Error('Review migration body boundaries');
  // Supabase's editor cannot see the RLS enable statements inside the loop.
  // State them explicitly too so nothing gets appended after the transaction.
  const tables = [...sql.matchAll(/create table wm_endpoint\.(stock_\w+)\(/g)];
  if (!tables.length) return sql;
  if (tables.length !== 7 || !sql.includes('end$secure$;')) throw Error('Review private stock storage');
  const rls = tables.map(([,name]) => 'alter table wm_endpoint.' + name + ' enable row level security;');
  return sql.replace('end$secure$;', () => ['end$secure$;', ...rls].join('\n'));
}
