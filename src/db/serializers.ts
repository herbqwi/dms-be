import { addTimestamps } from '../lib/timestamps';

type ModelWithTimestamps = {
  createdAt: Date;
  updatedAt: Date;
};

export const serializeModel = <T extends ModelWithTimestamps>(
  model: T
): Omit<T, 'createdAt' | 'updatedAt'> & { createdAt: string; updatedAt: string } => {
  const { createdAt, updatedAt, ...rest } = model;
  return addTimestamps(rest, createdAt, updatedAt);
};
