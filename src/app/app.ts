import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ObdService } from './core/obd.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  readonly obd = inject(ObdService);

  readonly statusLabel = computed(() => {
    switch (this.obd.state()) {
      case 'connected':
        return 'Conectado';
      case 'connecting':
        return 'Conectando…';
      case 'error':
        return 'Error';
      default:
        return 'Desconectado';
    }
  });

  readonly statusClass = computed(() => {
    switch (this.obd.state()) {
      case 'connected':
        return 'ok';
      case 'connecting':
        return 'warn';
      case 'error':
        return 'err';
      default:
        return 'idle';
    }
  });
}
