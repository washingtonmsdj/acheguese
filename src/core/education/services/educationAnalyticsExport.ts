import type { EducationAnalyticsData } from '@/core/education';
import { buildCsv, type CsvCellValue } from '@/shared/utils/csv';

function row(
  section: string,
  metric: string,
  value: CsvCellValue,
  dimension = '',
): CsvCellValue[] {
  return [section, metric, dimension, value];
}

export function buildEducationAnalyticsCsv(
  data: EducationAnalyticsData,
): string {
  const rows = [
    ['secao', 'metrica', 'dimensao', 'valor'],
    row('leads', 'total', data.leads.total),
    row('leads', 'novos', data.leads.new),
    row('leads', 'contatados', data.leads.contacted),
    row('leads', 'visita_agendada', data.leads.visitScheduled),
    row('leads', 'proposta_enviada', data.leads.proposalSent),
    row('leads', 'matriculados', data.leads.enrolled),
    row('leads', 'perdidos', data.leads.lost),
    row('leads', 'taxa_conversao_pct', data.leads.conversionRate),
    row(
      'leads',
      'media_dias_ate_primeiro_contato',
      data.leads.avgDaysToFirstContact,
    ),
    row('programas', 'total', data.programs.total),
    row('programas', 'ativos', data.programs.active),
    row('programas', 'taxa_ocupacao_media_pct', data.programs.avgEnrollmentRate),
    row('programas', 'vagas_totais', data.programs.totalVacancies),
    row('programas', 'vagas_preenchidas', data.programs.filledVacancies),
    row('eventos', 'total', data.events.total),
    row('eventos', 'proximos', data.events.upcoming),
    row('eventos', 'visitas_escolares', data.events.schoolToursCount),
    row('eventos', 'portas_abertas', data.events.openHouseCount),
    row('eventos', 'feiras_matricula', data.events.enrollmentFairCount),
  ];

  for (const grade of data.leads.byGrade ?? []) {
    rows.push(
      row('serie', 'leads', grade.leadCount, grade.grade),
      row('serie', 'matriculas', grade.enrollmentCount, grade.grade),
    );
  }

  for (const shift of data.leads.byShift ?? []) {
    rows.push(
      row('turno', 'leads', shift.leadCount, shift.shift),
      row('turno', 'matriculas', shift.enrollmentCount, shift.shift),
    );
  }

  if (data.schoolMetrics) {
    rows.push(
      row(
        'escola',
        'janela_matricula_aberta',
        data.schoolMetrics.enrollmentWindowOpen,
      ),
      row(
        'escola',
        'serie_mais_procurada',
        data.schoolMetrics.mostRequestedGrade,
      ),
      row(
        'escola',
        'turno_mais_procurado',
        data.schoolMetrics.mostRequestedShift,
      ),
    );
  }

  return buildCsv(rows);
}
