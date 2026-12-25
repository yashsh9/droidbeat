import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { Intro } from "./Intro";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <Intro>
      <App />
    </Intro>
  </React.StrictMode>,
);
