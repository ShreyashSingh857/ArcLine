import type { Port } from './composition.ts';

export function matchesPort(provider: Port, consumer: Port): boolean {
  return provider.contractId === consumer.contractId && provider.version === consumer.version &&
    provider.binding === consumer.binding && Object.entries(consumer.features).every(([name, required]) => {
      const offered = Object.hasOwn(provider.features, name) ? provider.features[name] : undefined;
      return Array.isArray(required) ? Array.isArray(offered) && required.every(value => offered.includes(value)) : offered === required;
    });
}
