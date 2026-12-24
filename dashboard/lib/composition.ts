export type FeatureValue = string | number | boolean | string[];
export type Port = {
  id: string;
  contractId: string;
  version: string;
  binding: string;
  features: Record<string, FeatureValue>;
};
export type AbstractModule = {
  id: string;
  name: string;
  type: string;
  version: string;
  runtime: string;
  dataAccess?: string;
  provides: Port[];
  requires: Port[];
};
