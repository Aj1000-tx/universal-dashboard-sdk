import { Component } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { RouterOutlet } from '@angular/router';
import { appConfig } from './app/app.config';

@Component({ selector: 'studio-root', imports: [RouterOutlet], template: '<router-outlet />' })
class Shell {}

bootstrapApplication(Shell, appConfig).catch(err => console.error(err));
