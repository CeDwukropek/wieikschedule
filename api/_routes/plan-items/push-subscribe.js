const {endpoint}=require('../../_lib/scheduleHttp');
const {subscribe}=require('../../_lib/pushNotifications');
// Turns notifications on for this device (or updates its plan, groups and topics).
module.exports=endpoint('POST',async(req,ctx)=>subscribe(ctx,req.body||{}));
