import {PrismaClient} from '@prisma/client';
import {statfs} from 'node:fs/promises';
const db=new PrismaClient();
try{
 const tasks=await db.processingTask.groupBy({by:['kind','state'],_count:true});
 const overdue=await db.processingTask.count({where:{state:'processing',leaseUntil:{lt:new Date()}}});
 const oldest=await db.processingTask.findFirst({where:{state:'queued'},orderBy:{createdAt:'asc'},select:{createdAt:true}});
 const disk=await statfs(process.env.RESUME_STORAGE_ROOT??'.private/resumes');
 const result={tasks,expiredLeases:overdue,oldestQueuedSeconds:oldest?Math.floor((Date.now()-oldest.createdAt.getTime())/1000):0,storageFreeBytes:disk.bavail*disk.bsize};
 console.log(JSON.stringify(result));
 if(overdue||result.oldestQueuedSeconds>900||result.storageFreeBytes<1024**3)process.exitCode=2;
}catch{console.error('OPERATIONS_STATUS_UNAVAILABLE');process.exitCode=1;}finally{await db.$disconnect();}
