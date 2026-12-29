import { AuthProvider } from "./features/auth/AuthProvider";
import React from 'react';
import ReactDOM from 'react-dom/client';
import "./styles/global.css";
import App from "./app/App";
import * as serviceWorkerRegistration from "./serviceWorkerRegistration";
import { checkStylesOnStart } from "./lib/styleCheck";

// A broken stored copy of the stylesheet would leave the app without any look (see src/lib/styleCheck.js).
checkStylesOnStart();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </React.StrictMode>
);

// Opens without a network and keeps itself on the newest version (see src/service-worker.js).
serviceWorkerRegistration.register();
