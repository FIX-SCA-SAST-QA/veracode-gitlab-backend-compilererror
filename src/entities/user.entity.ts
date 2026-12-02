import {
    Column,
    Entity,
    ManyToOne,
    OneToMany,
    JoinColumn,
    Index
} from "typeorm";
import { Region, Status } from '../model/Veracode';
import { Group } from './group.entity';
import { Metadata } from './metadata.entity';
import { Host } from "./host.entity";

@Entity('users')
export class User extends Metadata {
    @Index()
    @Column({ name: "user_id", type: "varchar", length: 100 })
    userId!: string;//veracodeUserId

    @Column({ name: 'installation_id', type: 'varchar', length: 255 })
    installationId!: string;

    @Column({ type: 'enum', enum: Region, default: Region.US })
    region!: Region;

    @Column({ type: 'enum', enum: Status, default: Status.NULL })
    installationStatus!: string;

    @Column({ name: 'scm_url', type: 'varchar', length: 255, nullable: true })
    scmUrl?: string;

    @Column({ name: 'veracode_organization_id', type: 'varchar', length: 255 })
    veracodeOrganizationId!: string;

    @OneToMany(() => Group, group => group.user)
    groups?: Group[];

    //Make host optional (cloud users will have NULL host_id)
    @ManyToOne(() => Host, host => host.users, {onDelete: 'CASCADE', nullable: true})
    @JoinColumn({name: 'host_id', referencedColumnName: 'id'})
    host?: Host | null;
}
