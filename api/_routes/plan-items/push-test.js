const {endpoint}=require('../../_lib/scheduleHttp');
const {sendTest}=require('../../_lib/pushNotifications');
// A test notification to one of the signed-in person's devices.
module.exports=endpoint('POST',async(req,ctx)=>sendTest(ctx,req.body||{}));
