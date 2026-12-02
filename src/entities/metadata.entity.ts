import {
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn
} from 'typeorm';

export enum Status {
    ACTIVE = 'ACTIVE',
    INACTIVE = 'INACTIVE',
    DELETED = 'DELETED'
}

export abstract class Metadata {
    @PrimaryGeneratedColumn()
    id?: number;

    @Column({
        type: 'enum',
        enum: Status,
        default: Status.ACTIVE
    })
    status!: Status;

    @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
    createdAt?: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' })
    updatedAt?: Date;
}