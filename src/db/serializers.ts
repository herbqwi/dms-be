type ModelWithTimestamps = {
  createdAt: Date | string;
  updatedAt: Date | string;
};

export const serializeModel = <T extends ModelWithTimestamps>(model: T): T => {
  return model;
};
