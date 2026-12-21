import { describe, test, expect } from 'bun:test';
import { annualSavingsPercent, toOffering, toCustomerInfo, resolveIsPro, limitsFor, purchaseErrorMessage, paywallHeadline, TIER_LIMITS } from './model';

const pkg = (id: string, type: string, price: number) => ({ identifier: id, packageType: type, product: { identifier: 'p.' + id, priceString: '$' + price, price, currencyCode: 'USD' } });

describe('subscription model', () => {
  test('savings rounded down: $3.99 vs $24.99 = 47%', () => {
    expect(annualSavingsPercent(3.99, 24.99)).toBe(47);
    expect(annualSavingsPercent(0, 24.99)).toBe(0);
    expect(annualSavingsPercent(1, 20)).toBe(0);
  });
  test('offering picks monthly/annual by package type', () => {
    const o = toOffering({ identifier: 'default', availablePackages: [pkg('$rc_monthly', 'MONTHLY', 3.99), pkg('$rc_annual', 'ANNUAL', 24.99)] })!;
    expect(o.monthly?.price).toBe(3.99);
    expect(o.annual?.localizedPrice).toBe('$24.99');
    expect(toOffering(null)).toBeNull();
    expect(toOffering({ identifier: 'x', availablePackages: [] })).toBeNull();
  });
  test('customer info reads the Pro entitlement', () => {
    const pro = toCustomerInfo({ managementURL: 'u', entitlements: { active: { Pro: { isActive: true, productIdentifier: 'dev.matchgolf.pro_annual', expirationDate: '2027-01-01', willRenew: true } } } });
    expect(pro.isPro).toBe(true);
    expect(pro.activeSubscription).toBe('dev.matchgolf.pro_annual');
    const free = toCustomerInfo({ managementURL: null, entitlements: { active: {} } });
    expect(free.isPro).toBe(false);
  });
  test('Pro from either source', () => {
    expect(resolveIsPro(true, 'free')).toBe(true);
    expect(resolveIsPro(null, 'pro')).toBe(true);
    expect(resolveIsPro(false, 'free')).toBe(false);
    expect(limitsFor(true)).toBe(TIER_LIMITS.pro);
  });
  test('cancel is not an error', () => {
    expect(purchaseErrorMessage({ userCancelled: true })).toBeNull();
    expect(purchaseErrorMessage(new Error('boom'))).toBe('boom');
  });
  test('headline adapts', () => {
    expect(paywallHeadline('Nassau').title).toBe('Play Nassau with MATCH Pro');
    expect(paywallHeadline().title).toBe('Unlock the full experience');
  });
});
