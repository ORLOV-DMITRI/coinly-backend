const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const prisma = require('../utils/database');

class AuthService {
    async hashPassword(password) {
        const saltRounds = 10;
        return await bcrypt.hash(password, saltRounds);
    }

    async comparePassword(password, hashedPassword) {
        return await bcrypt.compare(password, hashedPassword);
    }

    generateToken(user) {
        const payload = {
            userId: user.id,
            email: user.email,
            name: user.name
        };

        return jwt.sign(payload, process.env.JWT_SECRET, {
            expiresIn: '365d' // 1 год - практически вечный для разработки
        });
    }

    async register(userData) {
        const { email, password, name } = userData;

        const existingUser = await prisma.user.findUnique({
            where: { email }
        });

        if (existingUser) {
            throw new Error('Пользователь с таким email уже существует');
        }

        const hashedPassword = await this.hashPassword(password);

        const user = await prisma.user.create({
            data: {
                email,
                password: hashedPassword,
                name
            },
            select: {
                id: true,
                email: true,
                name: true,
                createdAt: true
            }
        });

        const token = this.generateToken(user);

        return { user, token };
    }

    async login(credentials) {
        const { email, password } = credentials;

        const user = await prisma.user.findUnique({
            where: { email }
        });

        if (!user || !user.password) {
            throw new Error('Invalid credentials');
        }

        const isPasswordValid = await this.comparePassword(password, user.password);

        if (!isPasswordValid) {
            throw new Error('Invalid credentials');
        }

        const userWithoutPassword = {
            id: user.id,
            email: user.email,
            name: user.name,
            createdAt: user.createdAt,
            monthlyBudget: user.monthlyBudget,
            monthStartDay: user.monthStartDay,
        };

        const token = this.generateToken(userWithoutPassword);

        return { user: userWithoutPassword, token };
    }

    async getUserById(userId) {
        console.log('getUserById called:', userId);
        try{
            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: {
                    id: true,
                    email: true,
                    name: true,
                    monthlyBudget: true,
                    monthStartDay: true,
                    createdAt: true,
                    updatedAt: true
                }
            });

            if (!user) {
                throw new Error('User not found');
            }

            console.log('getUserById success:', !!user);

            return user;
        }catch (error) {
            console.error('getUserById error:', error.code, error.message);
            throw error;
        }



    }

    verifyToken(token) {
        try {
            return jwt.verify(token, process.env.JWT_SECRET);
        } catch (error) {
            throw new Error('Invalid or expired token');
        }
    }

    /**
     * Обновить настройки пользователя (monthlyBudget, monthStartDay)
     */
    async updateSettings(userId, settings) {
        try {
            const { monthlyBudget, monthStartDay } = settings;

            // Валидация monthStartDay
            if (monthStartDay !== undefined) {
                if (typeof monthStartDay !== 'number' || monthStartDay < 1 || monthStartDay > 28) {
                    throw new Error('monthStartDay must be a number between 1 and 28');
                }
            }

            // Валидация monthlyBudget
            if (monthlyBudget !== undefined) {
                if (typeof monthlyBudget !== 'number' || monthlyBudget < 0) {
                    throw new Error('monthlyBudget must be a positive number');
                }
            }

            // Формируем объект обновления
            const updateData = {};
            if (monthlyBudget !== undefined) {
                updateData.monthlyBudget = monthlyBudget;
            }
            if (monthStartDay !== undefined) {
                updateData.monthStartDay = monthStartDay;
            }

            // Проверяем что есть что обновлять
            if (Object.keys(updateData).length === 0) {
                throw new Error('No settings to update');
            }

            // Обновляем пользователя
            const user = await prisma.user.update({
                where: { id: userId },
                data: updateData,
                select: {
                    id: true,
                    email: true,
                    name: true,
                    monthlyBudget: true,
                    monthStartDay: true,
                    createdAt: true,
                    updatedAt: true
                }
            });

            return { success: true, user };
        } catch (error) {
            console.error('Error updating settings:', error);
            throw error;
        }
    }
}

module.exports = new AuthService();