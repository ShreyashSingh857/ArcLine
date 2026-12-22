import type { Port } from './composition.ts';

export function matchesPort(provider: Port, consumer: Port): boolean {
  return provider.contractId === consumer.contractId && provider.version === consumer.version &&
    provider.binding === consumer.binding && Object.entries(consumer.features).every(([name, required]) => {
      const offered = Object.hasOwn(provider.features, name) ? provider.features[name] : undefined;
      return Array.isArray(required) ? Array.isArray(offered) && required.every(value => offered.includes(value)) : offered === required;
    });
}

export function suggestPortBinding(provided: readonly Port[], required: readonly Port[]) {
  const aligned = provided.flatMap(offer => required
    .filter(need => offer.contractId === need.contractId && offer.version === need.version && offer.binding === need.binding)
    .map(need => ({ sourcePort: offer.id, targetPort: need.id, direct: matchesPort(offer, need) })));
  const direct = aligned.filter(pair => pair.direct);
  const pair = direct.length === 1 ? direct[0] : aligned.length === 1 ? aligned[0] : undefined;
  return pair && { sourcePort: pair.sourcePort, targetPort: pair.targetPort };
}
