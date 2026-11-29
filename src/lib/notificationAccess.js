export const CONVOCATION_REMINDER_TYPE = 'stage_convocation_reminder';
export function notificationQuery(userId, unread = false) {
  const id=userId||'__none__';
  const own={recipient_id:id,type:{$ne:CONVOCATION_REMINDER_TYPE}};
  const shared={type:CONVOCATION_REMINDER_TYPE,recipient_ids:id};
  if(unread){own.is_read=false;shared.read_by={$nin:[id]};}
  return {$or:[own,shared]};
}
export const notificationIsRead=(n,userId)=>n.type===CONVOCATION_REMINDER_TYPE
  ? (n.read_by||[]).includes(userId) : n.is_read===true;
