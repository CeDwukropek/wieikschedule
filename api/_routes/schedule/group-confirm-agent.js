const {endpoint}=require('../../_lib/scheduleHttp');
const {applyGroupChanges}=require('../../_lib/groupSchedule');
const {verifiedPreviewChanges}=require('../../_lib/groupScheduleAgent');
// Saves the agent's preview of group changes only as signed for this person; the database checks the role and revision.
module.exports=endpoint('POST',async(req,ctx)=>applyGroupChanges(ctx,{changes:verifiedPreviewChanges(ctx,req.body)}));
