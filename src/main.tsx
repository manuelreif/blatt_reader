import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { finishLogin } from './drive/googleAuth'
import { initInstallPrompt } from './pwa/install'
import { initAutoUpdate } from './pwa/update'
import './styles.css'

// first: Google's answer to a login is in the address, where the router looks for its route
finishLogin()
initInstallPrompt()
initAutoUpdate()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
