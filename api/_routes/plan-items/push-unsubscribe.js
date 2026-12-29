const {getSupabaseAdminClient}=require('../../_lib/supabaseAdmin');
const {unsubscribe,resubscribe}=require('../../_lib/pushNotifications');
// Without sign-in: the device's endpoint is its own secret. Turns notifications off (also after signing out), or,
// with old_endpoint, moves them to a subscription the browser renewed (from the service worker).
module.exports=async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({ok:false,error:'METHOD_NOT_ALLOWED'});
  try{
    const body=req.body||{},db=getSupabaseAdminClient();
    return res.status(200).json({ok:true,...await(body.old_endpoint!==undefined?resubscribe(db,body):unsubscribe(db,body))});
  }catch(error){return res.status(error.statusCode||503).json({ok:false,error:error.code||'PUSH_UNAVAILABLE',
    message:error.statusCode?error.message:'Powiadomienia są chwilowo niedostępne.'});}
};
