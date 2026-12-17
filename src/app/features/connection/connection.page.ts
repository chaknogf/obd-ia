import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ObdService } from '../../core/obd.service';

@Component({
  selector: 'app-connection-page',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './connection.page.html',
  styleUrl: './connection.page.scss',
})
export class ConnectionPage {
  readonly obd = inject(ObdService);

  // local editable copy
  wsUrl = signal(this.obd.config().wsUrl);
  obdHost = signal(this.obd.config().obdHost);
  obdPort = signal(this.obd.config().obdPort);
  pollIntervalMs = signal(this.obd.config().pollIntervalMs);
  saved = signal(false);

  save(): void {
    const port = Number(this.obdPort());
    const poll = Number(this.pollIntervalMs());
    this.obd.updateConfig({
      transport: 'websocket',
      wsUrl: this.wsUrl().trim(),
      obdHost: this.obdHost().trim(),
      obdPort: Number.isFinite(port) && port > 0 ? port : 35000,
      pollIntervalMs: Number.isFinite(poll) && poll >= 250 ? poll : 800,
    });
    this.saved.set(true);
    setTimeout(() => this.saved.set(false), 1800);
  }

  async connect(): Promise<void> {
    this.save();
    await this.obd.connect();
    // Sync in case auto-detection picked a different bridge URL.
    const cfg = this.obd.config();
    this.wsUrl.set(cfg.wsUrl);
    this.obdHost.set(cfg.obdHost);
    this.obdPort.set(cfg.obdPort);
  }

  async disconnect(): Promise<void> {
    await this.obd.disconnect();
  }
}
