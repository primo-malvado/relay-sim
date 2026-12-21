import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { Landing } from './app/landing';

// No router: <base>editor/ is the editor, any other path is the landing page.
const isEditor = location.pathname.split('/').filter(Boolean).at(-1) === 'editor';

bootstrapApplication(isEditor ? App : Landing, appConfig)
  .catch((err) => console.error(err));
