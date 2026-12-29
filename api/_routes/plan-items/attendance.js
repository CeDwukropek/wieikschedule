const {endpoint}=require('../../_lib/scheduleHttp');
const {markAttendance}=require('../../_lib/absences');
// Marks one class occurrence as attended or missed (status null removes the mark).
module.exports=endpoint('POST',async(req,ctx)=>markAttendance(ctx,req.body||{}));
