// db is a PostgreSQL pool. Provider adapter must distinguish definitive rejection from uncertain delivery.
export async function claimDue(db){const result=await db.query(`WITH candidate AS (
 SELECT id FROM lite_posts WHERE status='scheduled' AND scheduled_at<=now()
 AND (retry_at IS NULL OR retry_at<=now()) ORDER BY scheduled_at,id
 FOR UPDATE SKIP LOCKED LIMIT 1
 ) UPDATE lite_posts p SET status='publishing',attempts=attempts+1,lease_until=now()+interval '10 minutes'
 FROM candidate WHERE p.id=candidate.id RETURNING p.*`);return result.rows[0]||null}
export async function recoverExpired(db){return db.query("UPDATE lite_posts SET status='uncertain',lease_until=NULL,last_error='Publicação interrompida; verificar na rede antes de repetir.' WHERE status='publishing' AND lease_until<=now()")}
export async function finish(db,post,outcome){let status='uncertain',retryAt=null,mediaId=null,message='Confirme a publicação na rede antes de tentar novamente.';if(outcome.kind==='published'&&outcome.mediaId){status='published';mediaId=String(outcome.mediaId);message=null}else if(outcome.kind==='rejected'){status='failed';message='Publicação recusada. Verifique a conta e a mídia.'}else if(outcome.kind==='safe_retry'){status=post.attempts<4?'scheduled':'failed';retryAt=status==='scheduled'?new Date(Date.now()+Math.min(30,2**post.attempts)*60000):null;message='Falha temporária antes do envio.'}return db.query("UPDATE lite_posts SET status=$1,retry_at=$2,provider_media_id=$3,last_error=$4,lease_until=NULL WHERE id=$5 AND user_id=$6 AND status='publishing' AND attempts=$7",[status,retryAt,mediaId,message,post.id,post.user_id,post.attempts])}
export async function runOne(db,publisher){await recoverExpired(db);const post=await claimDue(db);if(!post)return false;let result;try{result=await publisher(post)}catch{result={kind:'uncertain'}}await finish(db,post,result||{kind:'uncertain'});return true}
