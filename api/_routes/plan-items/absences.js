const {endpoint}=require('../../_lib/scheduleHttp');
const {listAbsences}=require('../../_lib/absences');
// The signed-in person's attendance marks and limits, with the limits starostas suggest in the given plans.
module.exports=endpoint('GET',async(req,ctx)=>listAbsences(ctx,req.query||{}));
