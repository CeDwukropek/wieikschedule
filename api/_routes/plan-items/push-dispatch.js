const {getSupabaseAdminClient}=require('../../_lib/supabaseAdmin');
const {checkDispatchSecret,dispatch}=require('../../_lib/pushNotifications');
// Sends due reminders and the starosta's changes. Called every 5 minutes by n8n (integrations/push/) with
// Authorization: Bearer PUSH_DISPATCH_SECRET; safe to call more often or twice at once.
module.exports=async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({ok:false,error:'METHOD_NOT_ALLOWED'});
  try{
    checkDispatchSecret(req);
    return res.status(200).json({ok:true,...await dispatch(getSupabaseAdminClient())});
  }catch(error){
    if(!error.statusCode)console.error('[push] dispatch failed',error?.code||error?.name||'ERROR');
    return res.status(error.statusCode||503).json({ok:false,error:error.code||'PUSH_UNAVAILABLE',
      message:error.statusCode?error.message:'Wysyłka powiadomień nie powiodła się.'});
  }
};
