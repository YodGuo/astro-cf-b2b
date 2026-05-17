import { describe, it, expect } from 'vitest';
import {
  formatInquiryCreated,
  formatSlaBreached,
  type InquiryCreatedPayload,
  type InquirySlaBreachedPayload,
} from './notification';

describe('formatInquiryCreated', () => {
  const base: InquiryCreatedPayload = {
    event: 'inquiry.created',
    inquiryId: 42,
    customerEmail: 'buyer@example.com',
    customerName: 'Jane Buyer',
  };

  it('renders title with the inquiry id', () => {
    expect(formatInquiryCreated(base).title).toBe('New Inquiry #42');
  });

  it('renders text with the customer name and email', () => {
    expect(formatInquiryCreated(base).text).toBe(
      '📩 From Jane Buyer <buyer@example.com>',
    );
  });

  it('round-trips numeric ids without conversion to string', () => {
    // Regression guard: M5 prerequisite changed inquiry id from UUID string
    // to AUTOINCREMENT integer. The template uses ${} interpolation which
    // would silently accept either, so we assert the rendered shape directly
    // for both small and large ids to catch any future formatter drift.
    expect(formatInquiryCreated({ ...base, inquiryId: 1 }).title)
      .toBe('New Inquiry #1');
    expect(formatInquiryCreated({ ...base, inquiryId: 99999 }).title)
      .toBe('New Inquiry #99999');
  });

  it('does not escape special characters (downstream renderers handle it)', () => {
    // Slack/Discord/WeCom each escape differently; this formatter intentionally
    // emits the raw text and the channel-specific payload helpers wrap it.
    const { text } = formatInquiryCreated({
      ...base,
      customerName: 'A & B <Co.>',
      customerEmail: 'a+b@example.com',
    });
    expect(text).toBe('📩 From A & B <Co.> <a+b@example.com>');
  });
});

describe('formatSlaBreached', () => {
  const base: InquirySlaBreachedPayload = {
    event: 'inquiry.sla_breached',
    inquiryId: 42,
    customerEmail: 'buyer@example.com',
    customerName: 'Jane Buyer',
    status: 'new',
    overdueMinutes: 15,
  };

  it('renders title with inquiry id and stage', () => {
    expect(formatSlaBreached(base).title).toBe('🔴 SLA Breach #42 (new)');
  });

  it('renders text with overdue duration and customer info', () => {
    expect(formatSlaBreached(base).text).toBe(
      'Overdue by 15min — Jane Buyer <buyer@example.com>',
    );
  });

  it('formats sub-hour overdue as Nmin', () => {
    expect(formatSlaBreached({ ...base, overdueMinutes: 5 }).text).toContain('5min');
    expect(formatSlaBreached({ ...base, overdueMinutes: 59 }).text).toContain('59min');
  });

  it('formats whole-hour overdue as Nh (no trailing 0min)', () => {
    expect(formatSlaBreached({ ...base, overdueMinutes: 60 }).text).toContain('1h');
    expect(formatSlaBreached({ ...base, overdueMinutes: 60 }).text).not.toContain('1h 0');
    expect(formatSlaBreached({ ...base, overdueMinutes: 180 }).text).toContain('3h');
  });

  it('formats mixed hours+minutes overdue', () => {
    expect(formatSlaBreached({ ...base, overdueMinutes: 75 }).text).toContain('1h 15min');
    expect(formatSlaBreached({ ...base, overdueMinutes: 125 }).text).toContain('2h 5min');
  });

  it('renders distinct stages in the title', () => {
    expect(formatSlaBreached({ ...base, status: 'processing' }).title).toContain('(processing)');
    expect(formatSlaBreached({ ...base, status: 'quoted' }).title).toContain('(quoted)');
  });

  it('clamps a zero or negative overdueMinutes to 0min (defensive)', () => {
    // Producer should always pass a non-negative value, but if a clock-
    // skew bug lets a negative through, the renderer must not throw.
    expect(formatSlaBreached({ ...base, overdueMinutes: 0 }).text).toContain('0min');
    expect(formatSlaBreached({ ...base, overdueMinutes: -5 }).text).toContain('0min');
  });
});
