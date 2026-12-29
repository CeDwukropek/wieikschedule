const {endpoint}=require('../../_lib/scheduleHttp');
const {confirmAbsenceChanges}=require('../../_lib/absenceAgent');
// Saves the absence marks and limits of an agent's preview, exactly as the tool prepared them.
module.exports=endpoint('POST',async(req,ctx)=>confirmAbsenceChanges(ctx,req.body||{}));
