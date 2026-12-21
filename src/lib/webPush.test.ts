import { describe, expect, it } from 'vitest';
import { keyBytes, sameKey } from './webPush';

const KEY = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';

describe('web push key', () => {
  it('decodes the server key to the 65 bytes the browser wants', () => {
    const bytes = keyBytes(KEY);
    expect(bytes.length).toBe(65);
    expect(bytes[0]).toBe(4);
    expect(keyBytes(`${KEY}=`)).toEqual(bytes);
  });

  it('notices a registration made with another key', () => {
    const bytes = keyBytes(KEY);
    expect(sameKey(bytes.slice().buffer, bytes)).toBe(true);
    const other = bytes.slice();
    other[64] ^= 1;
    expect(sameKey(other.buffer, bytes)).toBe(false);
    expect(sameKey(null, bytes)).toBe(false);
  });
});
