const {config}=require('../../_lib/pushNotifications');
// Whether phone notifications are on and the server's public key, needed by the browser to subscribe.
module.exports=async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET')return res.status(405).json({ok:false,error:'METHOD_NOT_ALLOWED'});
  return res.status(200).json({ok:true,...config()});
};
