import {
  AddressLookup,
  checkModelAddress,
  InvalidModelAddressError,
  PrivateModelAddressError,
} from './check-model-address';

// A resolver that answers every hostname with the given addresses, so no
// test depends on real DNS.
const resolvesTo =
  (...addresses: string[]): AddressLookup =>
  () =>
    Promise.resolve(addresses.map((address) => ({ address })));

const noDns: AddressLookup = () => {
  throw new Error('DNS lookup was not expected');
};

describe('checkModelAddress', () => {
  const saved = process.env.ALLOW_PRIVATE_ADDRESSES;

  afterEach(() => {
    if (saved === undefined) {
      delete process.env.ALLOW_PRIVATE_ADDRESSES;
    } else {
      process.env.ALLOW_PRIVATE_ADDRESSES = saved;
    }
  });

  it('does nothing for an empty base URL', async () => {
    process.env.ALLOW_PRIVATE_ADDRESSES = 'false';
    await expect(checkModelAddress(undefined, noDns)).resolves.toBeUndefined();
    await expect(checkModelAddress('', noDns)).resolves.toBeUndefined();
  });

  it('rejects anything but http and https, and unparseable URLs', async () => {
    for (const url of ['file:///etc/passwd', 'gopher://1.1.1.1', 'not a url']) {
      await expect(checkModelAddress(url, noDns)).rejects.toBeInstanceOf(
        InvalidModelAddressError,
      );
    }
  });

  describe('with ALLOW_PRIVATE_ADDRESSES=false (hosted)', () => {
    beforeEach(() => {
      process.env.ALLOW_PRIVATE_ADDRESSES = 'false';
    });

    it.each([
      'http://localhost:11434',
      'http://127.0.0.1',
      'http://[::1]:11434',
      'http://169.254.169.254/latest/meta-data',
      'http://169.254.170.2/v2/credentials',
      'http://10.0.0.5',
      'http://172.17.0.2:9200',
      'http://192.168.1.30',
      'http://100.64.0.1',
      'http://0.0.0.0',
      'http://[fd00::1]',
      'http://[fe80::1]',
      'http://[::ffff:127.0.0.1]',
      'http://[::ffff:a9fe:a9fe]',
    ])('refuses %s', async (url) => {
      const lookup = url.includes('localhost')
        ? resolvesTo('127.0.0.1', '::1')
        : noDns;
      await expect(checkModelAddress(url, lookup)).rejects.toBeInstanceOf(
        PrivateModelAddressError,
      );
    });

    it('refuses a public name that resolves to a private address', async () => {
      await expect(
        checkModelAddress('https://models.example.com', resolvesTo('10.1.2.3')),
      ).rejects.toBeInstanceOf(PrivateModelAddressError);
    });

    it('refuses a name when any one of its addresses is private', async () => {
      await expect(
        checkModelAddress(
          'https://models.example.com',
          resolvesTo('93.184.216.34', '127.0.0.1'),
        ),
      ).rejects.toBeInstanceOf(PrivateModelAddressError);
    });

    it('allows public addresses and names', async () => {
      await expect(
        checkModelAddress('https://203.0.113.10/v1', noDns),
      ).resolves.toBeUndefined();
      await expect(
        checkModelAddress(
          'https://api.example.com',
          resolvesTo('93.184.216.34', '2606:2800:220:1::1'),
        ),
      ).resolves.toBeUndefined();
    });

    it('passes a DNS failure through instead of allowing the URL', async () => {
      const failing: AddressLookup = () =>
        Promise.reject(new Error('getaddrinfo ENOTFOUND'));
      await expect(
        checkModelAddress('https://nowhere.example.com', failing),
      ).rejects.toThrow('ENOTFOUND');
    });
  });

  describe('with ALLOW_PRIVATE_ADDRESSES unset (homelab default)', () => {
    beforeEach(() => {
      delete process.env.ALLOW_PRIVATE_ADDRESSES;
    });

    it('allows localhost and LAN addresses', async () => {
      for (const url of [
        'http://127.0.0.1:11434',
        'http://192.168.1.30:11434',
        'http://[::1]:11434',
      ]) {
        await expect(checkModelAddress(url, noDns)).resolves.toBeUndefined();
      }
      await expect(
        checkModelAddress('http://ollama:11434', resolvesTo('172.18.0.4')),
      ).resolves.toBeUndefined();
    });

    it('still refuses link-local, where cloud metadata lives', async () => {
      for (const url of [
        'http://169.254.169.254',
        'http://169.254.170.2',
        'http://[fe80::1]',
      ]) {
        await expect(checkModelAddress(url, noDns)).rejects.toBeInstanceOf(
          PrivateModelAddressError,
        );
      }
    });
  });
});
