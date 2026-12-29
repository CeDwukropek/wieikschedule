const {endpoint}=require('../../_lib/scheduleHttp');
const {saveLimit}=require('../../_lib/absences');
// One's own limit of absences in a subject, or a starosta's suggestion for a group.
module.exports=endpoint('POST',async(req,ctx)=>saveLimit(ctx,req.body||{}));
