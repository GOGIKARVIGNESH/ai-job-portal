import type {PrismaClient} from '@prisma/client';
// Upgrade fixtures run against the historical schema BEFORE current migrations.
// Use parameterized SQL with an explicit return projection, not the current
// generated model (which may insert/default/select columns absent historically).
export async function createM5ResumeFixture(db:PrismaClient,candidateId:string){
 const rows=await db.$queryRaw<{id:string}[]>`
  INSERT INTO resumes(candidate_id,object_key,original_filename,media_type,byte_size,sha256,status)
  VALUES(${candidateId}::uuid,'legacy-fixture','legacy.pdf','application/pdf',1,${'a'.repeat(64)},'ready')
  RETURNING id`;
 if(rows.length!==1)throw new Error('Historical resume fixture creation failed');
 return rows[0]!;
}
