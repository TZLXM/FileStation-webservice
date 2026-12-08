import { applyTrustProxy } from './application-setup';

function fakeApp(set: jest.Mock | undefined) {
  return {
    getHttpAdapter: () => ({
      getInstance: () => (set ? { set } : {}),
    }),
  } as any;
}

const configService = (trustProxy: unknown) => ({
  get: (key: string) => (key === 'app.trustProxy' ? trustProxy : undefined),
}) as any;

describe('applyTrustProxy', () => {
  it('passes the configured trust proxy to the express instance', () => {
    const set = jest.fn();

    applyTrustProxy(fakeApp(set), configService('loopback,10.0.0.0/8'));

    expect(set).toHaveBeenCalledWith('trust proxy', 'loopback,10.0.0.0/8');
  });

  it('defaults to loopback when nothing is configured', () => {
    const set = jest.fn();

    applyTrustProxy(fakeApp(set), configService(undefined));

    expect(set).toHaveBeenCalledWith('trust proxy', 'loopback');
  });

  it('does nothing when the adapter exposes no express instance', () => {
    expect(() => applyTrustProxy(fakeApp(undefined), configService('loopback'))).not.toThrow();
  });
});
