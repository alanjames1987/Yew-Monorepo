import { Injectable } from '@nestjs/common';

@Injectable()
export class TestingService {
  constructor() {}

  async getTesting() {
    return {
      total: 0,
      results: [],
    };
  }
}
