#!/usr/bin/env node
// Prints a new VAPID key pair for phone notifications (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY in Vercel).
// Generate once: a new pair makes every existing subscription stop working until the person turns it on again.
const {generateVapidKeys}=require('../api/_lib/webPush');
const {publicKey,privateKey}=generateVapidKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${privateKey}`);
