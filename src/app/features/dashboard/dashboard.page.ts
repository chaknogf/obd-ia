import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ObdService } from '../../core/obd.service';
import { GaugeComponent } from '../../shared/gauge/gauge.component';

@Component({
  selector: 'app-dashboard-page',
  standalone: true,
  imports: [GaugeComponent, RouterLink],
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
})
export class DashboardPage {
  readonly obd = inject(ObdService);

  readonly rpm = computed(() => this.obd.readings()['010C']?.value ?? null);
  readonly speed = computed(() => this.obd.readings()['010D']?.value ?? null);
  readonly coolant = computed(() => this.obd.readings()['0105']?.value ?? null);
  readonly load = computed(() => this.obd.readings()['0104']?.value ?? null);
  readonly throttle = computed(() => this.obd.readings()['0111']?.value ?? null);
  readonly fuel = computed(() => this.obd.readings()['012F']?.value ?? null);

  readonly lastUpdateLabel = computed(() => {
    const t = this.obd.lastUpdate();
    if (!t) return 'Sin datos';
    const d = new Date(t);
    return `Actualizado ${d.toLocaleTimeString()}`;
  });

  readonly modeLabel = computed(() => 'OBD real (bridge)');

  async toggleConnection(): Promise<void> {
    if (this.obd.isConnected() || this.obd.isConnecting()) {
      await this.obd.disconnect();
    } else {
      await this.obd.connect();
    }
  }

  async refreshDtcs(): Promise<void> {
    await this.obd.readDtcs();
  }

  async clearDtcs(): Promise<void> {
    await this.obd.clearDtcs();
  }

  trackReading(_i: number, r: { pid: string }) {
    return r.pid;
  }

  trackDtc(_i: number, d: { code: string }) {
    return d.code;
  }

  dtcStatusLabel(status: string): string {
    if (status === 'pending') return 'Pendiente';
    if (status === 'permanent') return 'Permanente';
    return 'Guardado';
  }

  gearLabel(value: number | null | undefined): string {
    if (value === null || value === undefined) return '--';
    const v = Math.round(value);
    if (v === 0) return 'N';
    if (v >= 1 && v <= 8) return String(v);
    if (v === 121) return 'P';
    if (v === 125) return 'N';
    if (v === 126) return 'R';
    if (v === 127) return 'D';
    return String(v);
  }
}
