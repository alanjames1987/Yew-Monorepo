export class ServiceValuesDTO {
  constructor(value: any) {
    Object.assign(this, value);
  }

  public user: any;

  public dto: any;
}

export class ServiceValuesCreateOne {
  constructor(value: any) {
    Object.assign(this, value);
  }

  public user: any;

  public dto: any;
}

export class ServiceValuesReadMany {
  constructor(value: any) {
    Object.assign(this, value);
  }

  public user: any;

  public dto: any;
}

export class ServiceValuesReadOne {
  constructor(value: any) {
    Object.assign(this, value);
  }

  public user: any;

  public _id: string;
}

export class ServiceValuesUpdateOne {
  constructor(value: any) {
    Object.assign(this, value);
  }

  public user: any;

  public _id: string;

  public dto: any;
}

export class ServiceValuesDeleteOne {
  constructor(value: any) {
    Object.assign(this, value);
  }

  public user: any;

  public _id: string;
}
