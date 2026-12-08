import { Component, inject, signal } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AdminSettingsService } from '../../core/services/admin-settings.service';
import type { AdminFaq, AdminSettings } from '../../core/models/admin.model';
import { apiErrorMessage } from './admin-utils';

/** Las preguntas frecuentes son seis: se edita el texto, no la cantidad. */
const FAQ_COUNT = 6;
/** Vacío o un solo número internacional sin +: solo dígitos. */
const WHATSAPP_PATTERN = /^\s*(\d{10,15})?\s*$/;
export const FAQ_Q_MAX = 120;
export const FAQ_A_MAX = 1000;

@Component({
  selector: 'app-admin-settings-form',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './admin-settings-form.html',
})
export class AdminSettingsForm {
  private fb = inject(FormBuilder);
  private service = inject(AdminSettingsService);

  readonly qMax = FAQ_Q_MAX;
  readonly aMax = FAQ_A_MAX;

  loading = signal(true);
  saving = signal(false);
  saved = signal(false);
  error = signal<string | null>(null);
  whatsappSource = signal<'panel' | 'env' | 'none'>('none');
  effectiveWhatsapp = signal<string | null>(null);

  form = this.fb.nonNullable.group({
    whatsappNumber: ['', Validators.pattern(WHATSAPP_PATTERN)],
    whatsappSecondaryNumber: ['', Validators.pattern(WHATSAPP_PATTERN)],
    hoursWeekday: [''],
    hoursSaturday: [''],
    announcement: [''],
    instagramUrl: [''],
    facebookUrl: [''],
    storeAddress: [''],
    // '' = sin dato. Se convierte a número o null al guardar.
    foundingYear: [''],
    faqs: this.fb.array<FormGroup>([]),
    quoteMessageTemplate: [''],
  });

  get faqs(): FormArray<FormGroup> {
    return this.form.controls.faqs;
  }

  constructor() {
    this.service.get().subscribe({
      next: (s) => {
        this.patch(s);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('No pudimos cargar los ajustes.');
        this.loading.set(false);
      },
    });
  }

  private patch(s: AdminSettings) {
    this.form.patchValue({
      whatsappNumber: s.whatsappNumber,
      whatsappSecondaryNumber: s.whatsappSecondaryNumber ?? '',
      hoursWeekday: s.hoursWeekday,
      hoursSaturday: s.hoursSaturday,
      announcement: s.announcement,
      instagramUrl: s.instagramUrl,
      facebookUrl: s.facebookUrl,
      storeAddress: s.storeAddress,
      foundingYear: s.foundingYear ? String(s.foundingYear) : '',
      quoteMessageTemplate: s.quoteMessageTemplate,
    });
    this.faqs.clear();
    const list: AdminFaq[] = s.faqs?.length === FAQ_COUNT ? s.faqs : [];
    for (let i = 0; i < FAQ_COUNT; i++) {
      const f = list[i] ?? { q: '', a: '' };
      this.faqs.push(
        this.fb.nonNullable.group({
          q: [f.q, [Validators.required, Validators.maxLength(FAQ_Q_MAX)]],
          a: [f.a, [Validators.required, Validators.maxLength(FAQ_A_MAX)]],
        }),
      );
    }
    this.whatsappSource.set(s.whatsappSource);
    this.effectiveWhatsapp.set(s.effectiveWhatsapp);
  }

  /** Dice exactamente qué campo falla, en vez de un mensaje genérico. */
  private invalidReason(): string {
    if (this.form.controls.whatsappSecondaryNumber.invalid) {
      return 'Segundo WhatsApp: solo dígitos y con el 57 adelante (ej. 573046475104). Sin guiones ni espacios.';
    }
    if (this.form.controls.whatsappNumber.invalid) {
      return 'WhatsApp: un solo número, solo dígitos y con el 57 adelante (ej. 573162542637). Sin guiones ni espacios.';
    }
    const problems: string[] = [];
    this.faqs.controls.forEach((g, i) => {
      const q = g.get('q')!;
      const a = g.get('a')!;
      if (q.hasError('required')) problems.push(`a la pregunta ${i + 1} le falta el texto`);
      if (q.hasError('maxlength')) problems.push(`la pregunta ${i + 1} pasa de ${FAQ_Q_MAX} caracteres`);
      if (a.hasError('required')) problems.push(`a la pregunta ${i + 1} le falta la respuesta`);
      if (a.hasError('maxlength')) {
        problems.push(`la respuesta ${i + 1} tiene ${a.value.length} caracteres (máximo ${FAQ_A_MAX})`);
      }
    });
    return problems.length ? `Revisa: ${problems.join('; ')}.` : 'Revisa los campos marcados.';
  }

  async save() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set(this.invalidReason());
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.saved.set(false);
    const raw = this.form.getRawValue();
    const year = raw.foundingYear.trim();
    try {
      const s = await firstValueFrom(
        this.service.update({
          ...raw,
          foundingYear: year ? Number(year) : null,
          faqs: raw.faqs as AdminFaq[],
        }),
      );
      this.patch(s);
      this.saved.set(true);
    } catch (e: unknown) {
      this.error.set(apiErrorMessage(e, 'No se pudo guardar.'));
    } finally {
      this.saving.set(false);
    }
  }
}
