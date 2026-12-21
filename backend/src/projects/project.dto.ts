import { IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min, ValidateIf } from 'class-validator';

export class CreateProjectDto {
  @IsString() @IsNotEmpty() @MaxLength(120) name!: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
}

export class UpdateProjectDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
}

export class SaveBlueprintDto {
  @ValidateIf((_object, value) => value !== undefined) @IsString() @MaxLength(100) name?: string;
  @ValidateIf((_object, value) => value !== undefined) @IsIn([1]) schemaVersion?: number;
  @IsInt() @Min(0) revision!: number;
  @IsArray() nodes!: unknown[];
  @IsArray() edges!: unknown[];
}
